from pydantic import BaseModel


class TopicIn(BaseModel):
    title: str
    description: str = ""

class ModuleIn(BaseModel):
    number: int
    title: str
    topics: list[TopicIn]

class SyllabusStructure(BaseModel):
    modules: list[ModuleIn]