import uuid

from pydantic import BaseModel, ConfigDict, model_validator


class TopicIn(BaseModel):
    title: str
    description: str = ""


class ModuleIn(BaseModel):
    number: int
    title: str
    topics: list[TopicIn]


class SyllabusStructure(BaseModel):
    modules: list[ModuleIn]

    @model_validator(mode="after")
    def unique_module_numbers(self) -> "SyllabusStructure":
        numbers = [m.number for m in self.modules]
        if len(numbers) != len(set(numbers)):
            raise ValueError("Module numbers must be unique")
        return self


class TopicOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str


class ModuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    number: int
    title: str
    topics: list[TopicOut]


class SyllabusSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    filename: str
    status: str


class SyllabusOut(BaseModel):
    id: uuid.UUID
    subject_id: uuid.UUID
    filename: str
    status: str
    modules: list[ModuleOut]


class SyllabusConfirmOut(BaseModel):
    id: uuid.UUID
    status: str
    chunks_created: int
