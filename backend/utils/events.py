"""События для очереди задач: ставятся в очередь только после коммита (откат — ничего не уходит).

Пример: events.after_commit(db, "tasks.jobs.scores_changed", tournament_id)
"""
import logging

logger = logging.getLogger(__name__)


def after_commit(db, task_name: str, *args) -> None:
    db.info.setdefault("pc_events", set()).add((task_name, args))


def send(task_name: str, *args) -> None:
    from tasks.celery_app import app
    from utils import cache
    try:
        if app.conf.task_always_eager:
            app.tasks[task_name].apply(args=list(args))
        elif cache._client() is None:  # Redis только что не ответил: не ждём его ещё раз
            logger.warning(f"Redis down, skipped {task_name}{args}")
        else:
            app.send_task(task_name, args=list(args), retry=False)
    except Exception as e:  # очередь недоступна: данные уже в базе, страховочный пересчёт догонит
        logger.error(f"Failed to enqueue {task_name}{args}: {e}")


def _install() -> None:
    from sqlalchemy import event
    from sqlalchemy.orm import Session

    @event.listens_for(Session, "after_commit")
    def _after_commit(session):
        for name, args in sorted(session.info.pop("pc_events", ())):
            send(name, *args)

    @event.listens_for(Session, "after_rollback")
    def _after_rollback(session):
        session.info.pop("pc_events", None)


_install()
