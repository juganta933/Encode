"""Pydantic input/output schemas for the Campaign Auditor."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator


class PastPost(BaseModel):
    post_id: str = Field(..., min_length=1)
    post_date: date
    title: str = ""
    description: str | None = None
    tags: list[str] = Field(default_factory=list)
    views: int = Field(..., ge=0)
    likes: int = Field(..., ge=0)

    @field_validator("post_id")
    @classmethod
    def pid_not_blank(cls, v):
        return v.strip()

    @field_validator("tags", mode="before")
    @classmethod
    def tags_to_list(cls, v):
        if v is None:
            return []
        if isinstance(v, str):
            return [t.strip() for t in v.split("|") if t.strip()]
        return [str(t).strip() for t in v]


class Brief(BaseModel):
    topics: list[str] = Field(..., min_length=1)
    avoid: list[str] = Field(default_factory=list)

    @field_validator("topics")
    @classmethod
    def topics_valid(cls, v):
        out = [t.strip() for t in v if str(t).strip()]
        if not out:
            raise ValueError("topics must contain at least one valid topic")
        return out


class AuditRequest(BaseModel):
    as_of_date: date
    creator_id: str = Field(..., min_length=1)
    past_posts: list[PastPost] = Field(default_factory=list)
    brief: Brief

    @field_validator("creator_id")
    @classmethod
    def cid_not_blank(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("creator_id must not be blank")
        return v


class FlagOut(BaseModel):
    type: str
    severity: str
    detail: str
    evidence_post_ids: list[str] = Field(default_factory=list)


class AuditResponse(BaseModel):
    agent: str = "campaign_auditor"
    schema_version: str = "1.0"
    model_version: str = "audit-1"
    creator_id: str
    as_of_date: str
    trust_score: float | None = None
    fit_score: float | None = None
    status: str = "ok"
    flags: list[FlagOut] = Field(default_factory=list)
    excluded_content_found: list[dict[str, Any]] = Field(default_factory=list)
