"""The one paid step: asking the AI. Change models, prices or providers here."""

import asyncio
import logging
from dataclasses import dataclass

from langchain_core.messages import AIMessage, BaseMessage
from langchain_openai import ChatOpenAI
from pydantic import ValidationError

from app.config import Settings

from .models import AiReply

log = logging.getLogger(__name__)

SCHEMA = {
    "type": "json_schema",
    "json_schema": {"name": "reply", "strict": True, "schema": AiReply.model_json_schema()},
}


class AiFailed(Exception):
    """No model gave a usable answer."""


@dataclass
class Usage:
    model: str
    tokens_in: int = 0
    tokens_out: int = 0
    usd: float = 0
    ok: bool = False


def _model(settings: Settings, name: str, max_tokens: int) -> ChatOpenAI:
    return ChatOpenAI(
        model=name,
        api_key=settings.openrouter_api_key,
        base_url=settings.openrouter_base_url,
        max_tokens=max_tokens,
        temperature=0.4,
        timeout=settings.ai_timeout_s,
        max_retries=0,
        extra_body={
            # Paid "thinking" would cost more than the answer itself.
            "reasoning": {"enabled": False},
            "provider": {
                "require_parameters": True,
                "data_collection": "deny",  # nobody may keep or train on riders' trips
                "max_price": {
                    "prompt": settings.ai_max_usd_in,
                    "completion": settings.ai_max_usd_out,
                },
            },
        },
    ).bind(response_format=SCHEMA)


async def ask(
    settings: Settings, messages: list[BaseMessage], max_tokens: int, spent: list[Usage]
) -> AiReply:
    """Asks the main model, then the free backup. Every try is added to `spent`, also a failed one."""
    for name in filter(None, (settings.openrouter_model, settings.openrouter_backup_model)):
        usage = Usage(model=name)
        spent.append(usage)
        try:
            async with asyncio.timeout(settings.ai_timeout_s):
                answer = await _model(settings, name, max_tokens).ainvoke(messages)
            _count(answer, usage)
            reply = AiReply.model_validate_json(answer.text)
            check(reply)
        except (ValidationError, ValueError) as problem:
            log.warning("%s wrote something unusable: %s", name, problem)
        except Exception as problem:  # noqa: BLE001 - whatever goes wrong, the backup gets its turn
            log.warning("%s did not answer: %r", name, problem)
        else:
            usage.ok = True
            return reply
    raise AiFailed


def check(reply: AiReply) -> None:
    """The rules the JSON format can't express."""
    if reply.kind == "plan" and (not reply.days or any(not day.halts for day in reply.days)):
        raise ValueError("a plan without days or halts")
    if reply.kind in ("question", "answer") and not reply.reply.strip():
        raise ValueError("an empty reply")


def _count(answer: AIMessage, usage: Usage) -> None:
    told = answer.response_metadata.get("token_usage") or {}
    usage.tokens_in = told.get("prompt_tokens") or 0
    usage.tokens_out = told.get("completion_tokens") or 0
    usage.usd = told.get("cost") or 0
