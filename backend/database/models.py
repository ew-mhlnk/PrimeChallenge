from sqlalchemy import Column, Integer, String, Enum, ForeignKey, DateTime, Boolean, BigInteger, JSON, Text, Index, Date, LargeBinary
from sqlalchemy.orm import relationship
from sqlalchemy import false as sa_false
from sqlalchemy.sql import func
from sqlalchemy.schema import UniqueConstraint
from database.db import Base
import enum

class TournamentStatus(enum.Enum):
    PLANNED = "PLANNED"
    ACTIVE = "ACTIVE"
    CLOSED = "CLOSED"
    COMPLETED = "COMPLETED"

class Tournament(Base):
    __tablename__ = "tournaments"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    dates = Column(String)
    status = Column(Enum(TournamentStatus), default=TournamentStatus.PLANNED)
    sheet_name = Column(String, nullable=True)
    starting_round = Column(String)
    type = Column(String)
    start = Column(String)
    close = Column(String)
    tag = Column(String, nullable=True)
    surface = Column(String, nullable=True)
    defending_champion = Column(String, nullable=True)
    description = Column(String, nullable=True)
    # Для английского интерфейса; пустое поле — на сайте показывается русский текст
    name_en = Column(String, nullable=True)
    description_en = Column(String, nullable=True)
    matches_count = Column(String, nullable=True)
    month = Column(String, nullable=True)
    image_url = Column(String, nullable=True)
    # --- Новая сетка (админка, без Google Sheet) ---
    # legacy = старая схема через таблицу и имена; v2 = слоты + ID игроков
    bracket_mode = Column(String, nullable=False, server_default="legacy")
    draw_size = Column(Integer, nullable=True)  # 16/32/64/128
    picks_close_at = Column(DateTime(timezone=True), nullable=True)
    # Время поставил сервер по первому матчу (services/picks_close.py) и двигает его за расписанием; false: поставил админ
    picks_close_auto = Column(Boolean, nullable=False, default=False, server_default=sa_false())
    external_key = Column(String, nullable=True)  # турнир в API-Tennis: 'apitennis:<ключ>'
    start_date = Column(Date, nullable=True)  # из них автоматически считаются dates и month
    end_date = Column(Date, nullable=True)
    # Карточку архивного турнира поправили в админке: синк из таблицы её больше не перезаписывает
    # (сетка с листа при этом продолжает читаться).
    card_locked = Column(Boolean, nullable=False, default=False, server_default=sa_false())
    # Сетку архивного турнира поправили в админке: синк с листа её больше не перезаписывает.
    draw_locked = Column(Boolean, nullable=False, default=False, server_default=sa_false())

    # Страницы турнира на сайте тура: сервер читает PDF туров, unitedcup.com и wtatennis.com (services/site_schedule.py)
    draw_url = Column(String, nullable=True)
    schedule_url = Column(String, nullable=True)
    schedule_checked_at = Column(DateTime(timezone=True), nullable=True)
    schedule_full_at = Column(DateTime(timezone=True), nullable=True)  # когда прочитали все дни, а не только ближайшие
    schedule_error = Column(String, nullable=True)
    schedule_etag = Column(String, nullable=True)  # ETag или дата прочитанного PDF: пока они те же, файл не изменился
    draw_checked_at = Column(DateTime(timezone=True), nullable=True)
    draw_error = Column(String, nullable=True)
    draw_diff = Column(JSON, nullable=True)  # расхождения с сайтом, [] если всё совпало
    # Сетка из API-Tennis (services/draw_feed.py). Какой турнир читать, записано в external_key: 'apitennis:<ключ>'
    draw_feed_at = Column(DateTime(timezone=True), nullable=True)
    draw_feed = Column(JSON, nullable=True)  # итог последней загрузки: ошибка, расхождения, замены игроков

    true_draws = relationship("TrueDraw", back_populates="tournament")
    user_picks = relationship("UserPick", back_populates="tournament")
    scores = relationship("UserScore", back_populates="tournament")
    leaderboard_entries = relationship("Leaderboard", back_populates="tournament")

class TrueDraw(Base):
    __tablename__ = "true_draw"
    id = Column(Integer, primary_key=True, index=True)
    tournament_id = Column(Integer, ForeignKey("tournaments.id"), index=True)
    round = Column(String)
    match_number = Column(Integer)
    player1 = Column(String)
    player2 = Column(String)
    winner = Column(String, nullable=True)
    set1 = Column(String, nullable=True)
    set2 = Column(String, nullable=True)
    set3 = Column(String, nullable=True)
    set4 = Column(String, nullable=True)
    set5 = Column(String, nullable=True)

    __table_args__ = (UniqueConstraint('tournament_id', 'round', 'match_number', name='unique_match'),)
    tournament = relationship("Tournament", back_populates="true_draws")

class User(Base):
    __tablename__ = "users"
    user_id = Column(BigInteger, primary_key=True, index=True)
    first_name = Column(String)
    last_name = Column(String, nullable=True)
    username = Column(String, nullable=True)
    role = Column(String, nullable=False, server_default="user")  # user | admin
    lang = Column(String(2), nullable=True)  # ru | en: язык интерфейса при последнем открытии мини-аппа
    # Админ попросил бота писать ему, когда расписание вышло или изменилось (services/schedule_notify.py)
    notify_schedule = Column(Boolean, nullable=False, default=False, server_default=sa_false())
    # То же про основные сетки: бот присылает готовый пост на проверку (services/draw_post.py)
    notify_draws = Column(Boolean, nullable=False, default=False, server_default=sa_false())
    # Когда пользователь появился в базе. У старых — дата первого прогноза, если он был (миграция 0009).
    created_at = Column(DateTime(timezone=True), nullable=True, server_default=func.now())

    user_picks = relationship("UserPick", back_populates="user")
    scores = relationship("UserScore", back_populates="user")
    leaderboard_entries = relationship("Leaderboard", back_populates="user")

class UserPick(Base):
    __tablename__ = "user_picks"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id"), index=True)
    tournament_id = Column(Integer, ForeignKey("tournaments.id"), index=True)
    round = Column(String)
    match_number = Column(Integer)
    player1 = Column(String)
    player2 = Column(String)
    predicted_winner = Column(String, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="user_picks")
    tournament = relationship("Tournament", back_populates="user_picks")

class UserScore(Base):
    __tablename__ = "user_scores"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id"), index=True)
    tournament_id = Column(Integer, ForeignKey("tournaments.id"), index=True)
    score = Column(Integer, default=0)
    correct_picks = Column(Integer, default=0)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    user = relationship("User", back_populates="scores")
    tournament = relationship("Tournament", back_populates="scores")

class Leaderboard(Base):
    __tablename__ = "leaderboard"
    id = Column(Integer, primary_key=True, index=True)
    tournament_id = Column(Integer, ForeignKey("tournaments.id"), index=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id"), index=True)
    rank = Column(Integer)
    score = Column(Integer)
    correct_picks = Column(Integer)
    # УБРАЛИ total_picks ЧТОБЫ НЕ ПАДАЛО
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
    
    user = relationship("User", back_populates="leaderboard_entries")
    tournament = relationship("Tournament", back_populates="leaderboard_entries")

class DailyMatch(Base):
    __tablename__ = "daily_matches"
    id = Column(String, primary_key=True, index=True)
    tournament = Column(String)
    status = Column(String, default="PLANNED")
    round = Column(String, nullable=True)
    start_time = Column(DateTime, index=True)
    player1 = Column(String)
    player2 = Column(String)
    score = Column(String, nullable=True)
    winner = Column(Integer, nullable=True)
    # sheet: пришёл из Google-таблицы и синхронизация может его менять; admin: создан или поправлен в админке,
    # синхронизация его больше не трогает.
    source = Column(String, nullable=False, default="sheet", server_default="sheet")
    hidden = Column(Boolean, nullable=False, default=False, server_default=sa_false())
    player1_id = Column(Integer, ForeignKey("players.id", ondelete="SET NULL"), nullable=True)
    player2_id = Column(Integer, ForeignKey("players.id", ondelete="SET NULL"), nullable=True)
    picks = relationship("DailyPick", back_populates="match", cascade="all, delete-orphan")

class DailyPick(Base):
    __tablename__ = "daily_picks"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id"), index=True)
    match_id = Column(String, ForeignKey("daily_matches.id"), index=True)
    predicted_winner = Column(Integer)
    is_correct = Column(Boolean, nullable=True)
    points = Column(Integer, default=0)
    created_at = Column(DateTime, server_default=func.now())
    user = relationship("User")
    match = relationship("DailyMatch", back_populates="picks")

class DailyLeaderboard(Base):
    __tablename__ = "daily_leaderboard"
    user_id = Column(BigInteger, ForeignKey("users.user_id"), primary_key=True)
    total_points = Column(Integer, default=0)
    correct_picks = Column(Integer, default=0)
    total_picks = Column(Integer, default=0)
    user = relationship("User")

# === ИТОГОВЫЕ ТУРНИРЫ (WTA/ATP FINALS) ===
class FinalsDraw(Base):
    """Этап итогового турнира: GROUP_A, GROUP_B, SF или F."""
    __tablename__ = "finals_draw"
    id = Column(Integer, primary_key=True, index=True)
    tournament_id = Column(Integer, ForeignKey("tournaments.id"), index=True, nullable=False)
    stage = Column(String, nullable=False)
    title = Column(String, nullable=True)
    players = Column(JSON, nullable=False, default=list)
    columns = Column(JSON, nullable=False, default=list)
    table_rows = Column(JSON, nullable=False, default=list)
    winners = Column(JSON, nullable=False, default=list)
    opens_at = Column(DateTime(timezone=True), nullable=True)
    closes_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint('tournament_id', 'stage', name='unique_finals_stage'),)

class FinalsPick(Base):
    """Выбор пользователя на этап. В picks лежит список имен."""
    __tablename__ = "finals_picks"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id"), index=True, nullable=False)
    tournament_id = Column(Integer, ForeignKey("tournaments.id"), index=True, nullable=False)
    stage = Column(String, nullable=False)
    picks = Column(JSON, nullable=False, default=list)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint('user_id', 'tournament_id', 'stage', name='unique_finals_pick'),)


# === НОВАЯ МОДЕЛЬ СЕТКИ (v2): игроки по ID, сетка по слотам ===
class Player(Base):
    """Справочник игроков. Имя на двух языках, ключ источника данных опционален."""
    __tablename__ = "players"
    id = Column(Integer, primary_key=True)
    external_key = Column(String, nullable=True, unique=True)
    name_en = Column(String, nullable=False, index=True)
    name_ru = Column(String, nullable=True, index=True)
    country = Column(String, nullable=True)
    photo_url = Column(String, nullable=True)
    tour = Column(String, nullable=True, index=True)  # ATP | WTA
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PlayerAlias(Base):
    """Другие написания имени игрока: 'J. Sinner' из API, старые варианты из таблицы.
    alias хранится в нижнем регистре с одиночными пробелами, поиск по нему точный."""
    __tablename__ = "player_aliases"
    id = Column(Integer, primary_key=True)
    player_id = Column(Integer, ForeignKey("players.id", name="fk_player_aliases_player", ondelete="CASCADE"),
                       nullable=False, index=True)
    alias = Column(String, nullable=False, unique=True)


class BracketMatch(Base):
    """Матч сетки. Раунд считается от номера (1 = первый круг), а не берётся из источника.

    Победитель матча (round_no, position) проходит в (round_no + 1, ceil(position / 2)):
    нечётная позиция -> player1, чётная -> player2.
    """
    __tablename__ = "bracket_matches"
    id = Column(Integer, primary_key=True)
    tournament_id = Column(Integer, ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    round_no = Column(Integer, nullable=False)
    position = Column(Integer, nullable=False)
    player1_id = Column(Integer, ForeignKey("players.id"), nullable=True)
    player2_id = Column(Integer, ForeignKey("players.id"), nullable=True)
    seed1 = Column(String, nullable=True)  # "1", "WC", "Q", "LL"
    seed2 = Column(String, nullable=True)
    winner_id = Column(Integer, ForeignKey("players.id"), nullable=True)
    score = Column(String, nullable=True)
    # scheduled | finished | bye | walkover | retired
    status = Column(String, nullable=False, server_default="scheduled")
    scheduled_at = Column(DateTime(timezone=True), nullable=True)
    locked = Column(Boolean, nullable=False, server_default="false")  # ручная правка: автоимпорт не трогает
    source = Column(String, nullable=False, server_default="manual")  # manual | import | cleared (результат снят в админке)
    external_key = Column(String, nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    player1 = relationship("Player", foreign_keys=[player1_id])
    player2 = relationship("Player", foreign_keys=[player2_id])
    winner = relationship("Player", foreign_keys=[winner_id])

    __table_args__ = (UniqueConstraint("tournament_id", "round_no", "position", name="uq_bracket_slot"),)


class BracketPick(Base):
    """Прогноз v2: юзер считает, что в матче (round_no, position) выиграет player_id."""
    __tablename__ = "bracket_picks"
    id = Column(Integer, primary_key=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id"), nullable=False, index=True)
    tournament_id = Column(Integer, ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    round_no = Column(Integer, nullable=False)
    position = Column(Integer, nullable=False)
    player_id = Column(Integer, ForeignKey("players.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("user_id", "tournament_id", "round_no", "position", name="uq_bracket_pick"),
    )


class UserIdentity(Base):
    """Способ входа на сайте: telegram (provider_uid = Telegram ID) или yandex."""
    __tablename__ = "user_identities"
    id = Column(Integer, primary_key=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True)
    provider = Column(String, nullable=False)
    provider_uid = Column(String, nullable=False)
    email = Column(String, nullable=True)
    avatar_url = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    last_login_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("provider", "provider_uid", name="uq_identity_provider_uid"),)


class AdminAuditLog(Base):
    """Журнал правок из админки: кто, что, было/стало."""
    __tablename__ = "admin_audit_log"
    id = Column(Integer, primary_key=True)
    admin_user_id = Column(BigInteger, nullable=False, index=True)
    action = Column(String, nullable=False)
    entity = Column(String, nullable=False)
    entity_id = Column(String, nullable=True)
    before = Column(JSON, nullable=True)
    after = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class Image(Base):
    """Картинки, загруженные из админки (обложки турниров). Отдаются по /images/{id}."""
    __tablename__ = "images"
    id = Column(Integer, primary_key=True)
    content_type = Column(String, nullable=False)
    data = Column(LargeBinary, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Room(Base):
    """Комната друзей: своя таблица лидеров по турнирам и сезону."""
    __tablename__ = "rooms"
    id = Column(Integer, primary_key=True)
    code = Column(String(16), nullable=False, unique=True)
    name = Column(String(60), nullable=False)
    owner_id = Column(BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True)
    is_private = Column(Boolean, nullable=False, server_default=sa_false(), default=False)
    # Вход за задания: видна всем в каталоге, но закрыта (is_private тоже True). Создаёт и ведёт админ
    by_tasks = Column(Boolean, nullable=False, server_default=sa_false(), default=False)
    description = Column(String(500), nullable=True)
    description_en = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class RoomMember(Base):
    __tablename__ = "room_members"
    __table_args__ = (UniqueConstraint("room_id", "user_id", name="uq_room_member"),)
    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(10), nullable=False, server_default="member", default="member")  # member | pending
    joined_at = Column(DateTime(timezone=True), server_default=func.now())


class RoomReport(Base):
    """Жалоба на комнату (название, спам и т.п.) — разбирает админ."""
    __tablename__ = "room_reports"
    __table_args__ = (UniqueConstraint("room_id", "reporter_id", name="uq_room_report"),)
    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    reporter_id = Column(BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False)
    reason = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class SeasonPrediction(Base):
    """Предсказания на сезон: ответы на опрос перед стартом года. В конце сезона их сверяют с итогами.

    answers: {"no1": {"m": "jannik-sinner", "w": "aryna-sabalenka"}, ...}, ключи игроков из services/season_players.py.
    code попадает в ссылку на карточку, которой игрок делится.
    """
    __tablename__ = "season_predictions"
    id = Column(Integer, primary_key=True)
    user_id = Column(BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True)
    season = Column(Integer, nullable=False)
    code = Column(String(16), nullable=False, unique=True)
    answers = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("user_id", "season", name="uq_season_prediction"),)


class ScheduleMatch(Base):
    """Матч из расписания по кортам с сайта тура. Виден только в админке, в игру не попадает."""
    __tablename__ = "schedule_matches"
    __table_args__ = (UniqueConstraint("tournament_id", "key", name="uq_schedule_match"),)
    id = Column(Integer, primary_key=True)
    tournament_id = Column(Integer, ForeignKey("tournaments.id", ondelete="CASCADE"), nullable=False, index=True)
    key = Column(String(120), nullable=False)
    day = Column(Date, nullable=False)  # день по месту проведения
    court = Column(String, nullable=False)
    court_order = Column(Integer, nullable=False)
    position = Column(Integer, nullable=False)
    round = Column(String, nullable=True)
    player1 = Column(String, nullable=False)
    player2 = Column(String, nullable=False)
    kind = Column(String(10), nullable=False)  # singles | doubles
    # Игроки стороны: [{"name", "country", "player_id"}]. В паре двое; пока состав не объявлен, список пуст
    side1 = Column(JSON, nullable=False, default=list, server_default="[]")
    side2 = Column(JSON, nullable=False, default=list, server_default="[]")
    stage = Column(String(8), nullable=True)  # R128 | R64 | R32 | R16 | QF | SF | F | RR | Q
    not_before = Column(Boolean, nullable=False, default=False, server_default=sa_false())
    starts_at = Column(DateTime(timezone=True), nullable=True)
    time_text = Column(String, nullable=True)  # как на сайте: Not Before 5:00 pm, Followed By
    # Время матча для Дейли и постов: starts_at, а у «следом» — предыдущий матч на корте плюс 1,5 часа
    expected_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(10), nullable=False)  # planned | live | finished | cancelled
    changes = Column(JSON, nullable=True)  # что поменялось в последний раз: поле -> старое значение
    changed_at = Column(DateTime(timezone=True), nullable=True)


class ScheduleTerm(Base):
    """Русское написание для поста с расписанием, введённое в админке: имя игрока или название корта."""
    __tablename__ = "schedule_terms"
    key = Column(String(120), primary_key=True)  # английское написание, services.schedule_post.term_key
    ru = Column(String(120), nullable=False)


class ScheduleNotice(Base):
    """О каком расписании турнира на день бот уже написал. С ним сравниваем, чтобы найти изменения."""
    __tablename__ = "schedule_notices"
    tournament_id = Column(Integer, ForeignKey("tournaments.id", ondelete="CASCADE"), primary_key=True)
    day = Column(Date, primary_key=True)
    matches = Column(JSON, nullable=False)  # ключ матча -> {court, time, not_before, players}
    sent_at = Column(DateTime(timezone=True), nullable=False)


class ScheduleSheet(Base):
    """Google-таблица админов, куда сервер пишет расписание (services/schedule_sheet.py). Строка одна, id = 1.
    Ссылка только здесь, в коде её нет: репозиторий открытый, а таблицу может править любой, у кого есть ссылка."""
    __tablename__ = "schedule_sheet"
    id = Column(Integer, primary_key=True)
    spreadsheet_id = Column(String(120), nullable=False)
    tab = Column(String(100), nullable=False)
    enabled = Column(Boolean, nullable=False, default=False, server_default=sa_false())
    # Ключ строки -> {"v": что записал сервер по колонкам, "m": цветные пометки}. Ячейка отличается от "v": правил админ
    written = Column(JSON, nullable=False, default=dict, server_default="{}")
    players = Column(JSON, nullable=False, default=list, server_default="[]")  # лист Players: [en, short_en, ru, страна]
    missing = Column(JSON, nullable=False, default=list, server_default="[]")  # кого нет в Players
    synced_at = Column(DateTime(timezone=True), nullable=True)
    error = Column(String(300), nullable=True)


class DrawPost(Base):
    """Пост с основной сеткой турнира для Telegram-канала (services/draw_post.py). В канал его отправляет бот
    (bot/draw_publish.py), и только когда админ нажал «Опубликовать»."""
    __tablename__ = "draw_posts"
    tournament_id = Column(Integer, ForeignKey("tournaments.id", ondelete="CASCADE"), primary_key=True)
    version = Column(String(40), nullable=False)  # отпечаток первого круга: другой, когда сетка изменилась
    token = Column(String(16), nullable=False)    # выпуск поста: по старым кнопкам устаревшая сетка не уйдёт
    card = Column(JSON, nullable=False)           # что рисовать на картинке
    state = Column(String(10), nullable=False, default="new", server_default="new")  # new | sent | published | skipped
    drafts = Column(JSON, nullable=False, default=dict, server_default="{}")  # Telegram ID админа -> [ID сообщений поста]
    sent_at = Column(DateTime(timezone=True), nullable=True)
    tries = Column(Integer, nullable=False, default=0, server_default="0")
    tried_at = Column(DateTime(timezone=True), nullable=True)
    error = Column(String(300), nullable=True)
    published_at = Column(DateTime(timezone=True), nullable=True)
    published_by = Column(BigInteger, nullable=True)


class DrawPostSettings(Base):
    """Куда и с каким текстом публиковать сетки. Строка одна, id = 1."""
    __tablename__ = "draw_post_settings"
    id = Column(Integer, primary_key=True)
    channel = Column(String(64), nullable=True)  # @имя или числовой ID
    channel_title = Column(String(200), nullable=True)
    template = Column(Text, nullable=True)       # пусто: текст из кода


class H2H(Base):
    """Личные встречи пары игроков, загруженные из API-Tennis впрок (services/h2h.py).
    Пара хранится по ключам API, а не по нашим ID: слияние дублей в админке её не ломает. key1 < key2."""
    __tablename__ = "h2h"
    key1 = Column(String(20), primary_key=True)
    key2 = Column(String(20), primary_key=True)
    wins1 = Column(Integer, nullable=False, default=0, server_default="0")
    wins2 = Column(Integer, nullable=False, default=0, server_default="0")
    # Свежие сверху: {date, tournament, round, winner: 1|2, sets: [["6", "4"], …] или null, result: [2, 0] или null}
    matches = Column(JSON, nullable=True)
    fetched_at = Column(DateTime(timezone=True), nullable=True, index=True)  # когда API ответил
    failed_at = Column(DateTime(timezone=True), nullable=True, index=True)  # когда последний запрос не удался
    error = Column(String(300), nullable=True)  # и почему; ключа API в тексте нет
