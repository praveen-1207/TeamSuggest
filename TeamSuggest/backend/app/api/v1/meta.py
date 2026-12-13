from fastapi import APIRouter, Depends

from app.api.deps import require_authenticated_user
from app.models.enums import CATEGORIES, SuggestionStatus
from app.schemas.views import MetaOut

router = APIRouter(prefix="/meta", tags=["meta"], dependencies=[Depends(require_authenticated_user)])


@router.get("", response_model=MetaOut)
def meta():
    return MetaOut(categories=list(CATEGORIES), statuses=[s.value for s in SuggestionStatus])
