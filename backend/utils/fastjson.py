"""Быстрый JSON-ответ для больших данных.

FastAPI по умолчанию прогоняет ответ через jsonable_encoder и проверку response_model: для сетки на 128
это ~10 мс процессора на запрос, json.dumps — ~1 мс. Формат тот же: даты в ISO, enum — значением.
"""
import enum
import json
from datetime import date, datetime, time
from decimal import Decimal
from uuid import UUID

from fastapi.responses import Response


def _default(o):
    if isinstance(o, (datetime, date, time)):
        return o.isoformat()
    if isinstance(o, enum.Enum):
        return o.value
    if isinstance(o, Decimal):
        return int(o) if o == o.to_integral_value() else float(o)
    if isinstance(o, (set, frozenset)):
        return list(o)
    if isinstance(o, UUID):
        return str(o)
    if hasattr(o, "model_dump"):
        return o.model_dump(mode="json")
    raise TypeError(f"Not JSON serializable: {type(o).__name__}")


def dumps(data) -> str:
    return json.dumps(data, default=_default, ensure_ascii=False, separators=(",", ":"))


def response(data) -> Response:
    return Response(content=dumps(data).encode("utf-8"), media_type="application/json")
