import uuid

from pydantic import BaseModel


class SearchResultOut(BaseModel):
    chunk_id: uuid.UUID
    topic_id: uuid.UUID
    topic_title: str
    module_number: int
    text: str
    score: float
