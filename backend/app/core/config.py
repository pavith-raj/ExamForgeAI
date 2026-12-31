from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15

    groq_api_key: str
    groq_model: str = "openai/gpt-oss-20b"
    groq_vision_model: str = "meta-llama/llama-4-scout-17b-16e-instruct"
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dim: int = 384
    storage_dir: str = "storage"
    cors_origins: str = "http://localhost:3000"


settings = Settings()  # type: ignore[call-arg]
