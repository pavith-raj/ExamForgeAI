import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import StringConstraints
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_roles
from app.db.models import AppUser, Role
from app.db.repositories import ChunkRepository, SubjectRepository
from app.schemas.search import SearchResultOut
from app.services import embeddings

router = APIRouter(tags=["search"])

_SUBJECT_ROLES = require_roles(Role.LECTURER, Role.HOD)
_TrimmedQuery = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=500),
    Query(),
]


@router.get("/subjects/{subject_id}/search", response_model=list[SearchResultOut])
def search_subject(
    subject_id: uuid.UUID,
    q: _TrimmedQuery,
    user: Annotated[AppUser, Depends(_SUBJECT_ROLES)],
    db: Annotated[Session, Depends(get_db)],
    k: Annotated[int, Query(ge=1, le=20)] = 5,
) -> list[SearchResultOut]:
    if SubjectRepository(db, user).get(subject_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")

    query_vector = embeddings.embed_texts([q])[0]
    results = ChunkRepository(db, user).search(subject_id, query_vector, k)
    if results is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return results
