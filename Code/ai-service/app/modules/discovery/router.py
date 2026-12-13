import logging

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.api.health import get_ollama_client
from app.core.envelope import RequestEnvelope, TaskType
from app.core.logging import get_logger, log_event
from app.core.ollama_client import OllamaClient, OllamaTimeoutError, OllamaUnavailableError
from app.core.prompt_loader import PromptError
from app.core.security import require_service_key
from app.modules.discovery.service import DiscoveryOutputError, run_discovery_chat

logger = get_logger(__name__)

router = APIRouter(prefix="/v1/discovery", dependencies=[Depends(require_service_key)])


def _failure(status: int, code: str, message: str) -> HTTPException:
    return HTTPException(status_code=status, detail={"code": code, "message": message})


@router.post("/chat")
async def discovery_chat(
    envelope: RequestEnvelope,
    client: OllamaClient = Depends(get_ollama_client),
) -> JSONResponse:
    if envelope.task_type is not TaskType.DISCOVERY_CHAT:
        raise _failure(400, "TASK_MISMATCH", "This endpoint only handles discovery_chat")

    try:
        response = await run_discovery_chat(envelope, client)
    except ValidationError as exc:
        raise _failure(422, "CONTEXT_INVALID", "The discovery context is not valid") from exc
    except PromptError as exc:
        raise _failure(400, "PROMPT_NOT_FOUND", "The prompt version is not available") from exc
    except OllamaTimeoutError as exc:
        raise _failure(504, "AI_MODEL_TIMEOUT", "The language model took too long") from exc
    except OllamaUnavailableError as exc:
        raise _failure(503, "AI_MODEL_UNAVAILABLE", "The language model is not available") from exc
    except DiscoveryOutputError as exc:
        log_event(
            logger,
            logging.WARNING,
            "discovery.output_rejected",
            code=exc.error.code,
            issues=exc.error.issues,
        )
        raise _failure(502, "AI_OUTPUT_INVALID", "The model output did not pass validation") from exc

    return JSONResponse(content=response.to_payload())
