"""Pydantic v2 domain schemas enforcing RemediateHQ compliance invariants."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

UserRole = Literal[
    "CONTROL_OWNER",
    "EVIDENCE_REVIEWER",
    "READ_ONLY_AUDITOR",
    "ADMIN",
    "SUPER_ADMIN",
]

EvidenceStatus = Literal[
    "Requested",
    "Submitted",
    "Under Review",
    "Accepted",
    "Rejected",
    "Expired",
]

EffectivenessStatus = Literal["Not Assessed", "Effective", "Ineffective"]
FindingSeverity = Literal["Low", "Medium", "High", "Critical"]
FindingStatus = Literal["Open", "Remediation Submitted", "Closed", "Reopened"]


class HealthResponse(BaseModel):
    """Non-sensitive service health & compliance posture metadata."""

    status: Literal["ok"]
    platform: str
    tenant_context: str
    environment: str
    timestamp_utc: datetime


class ControlCreate(BaseModel):
    """Payload to register a new security control with NIST CSF 2.0 mapping."""

    id: str = Field(..., min_length=3, max_length=20, examples=["CTL-01"])
    title: str = Field(..., min_length=5, max_length=200)
    domain: str = Field(..., min_length=3, max_length=80)
    objective: str = Field(..., min_length=10)
    owner_id: UUID
    review_frequency: str = Field(..., min_length=3, max_length=40)
    regulatory_reference: str = Field(..., min_length=3, max_length=200)
    nist_csf_code: str = Field(..., min_length=3, max_length=30)
    nist_mapping_explanation: str = Field(..., min_length=10)


class ControlRead(BaseModel):
    """Read schema explicitly separating evidence_status from effectiveness_status."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    domain: str
    objective: str
    owner_id: UUID
    review_frequency: str
    regulatory_reference: str
    nist_csf_code: str
    nist_mapping_explanation: str
    evidence_status: EvidenceStatus
    effectiveness_status: EffectivenessStatus
    created_at: datetime


class EvidenceReviewRequest(BaseModel):
    """Reviewer decision schema requiring a written reason when rejecting evidence."""

    decision: Literal["Accepted", "Rejected"]
    reviewer_comment: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_comment_on_rejection(self) -> "EvidenceReviewRequest":
        if self.decision == "Rejected" and (
            not self.reviewer_comment or not self.reviewer_comment.strip()
        ):
            raise ValueError("A written reviewer_comment is mandatory when rejecting evidence.")
        return self


class ControlTestCreate(BaseModel):
    """Dedicated effectiveness test submission schema."""

    control_id: str = Field(..., min_length=3, max_length=20)
    evidence_id: str | None = Field(default=None, max_length=20)
    test_procedure: str = Field(..., min_length=10)
    sample_examined: str = Field(..., min_length=5)
    expected_result: str = Field(..., min_length=5)
    actual_result: str = Field(..., min_length=5)
    conclusion: Literal["Effective", "Ineffective"]


class FindingReopenRequest(BaseModel):
    """Schema requiring an explicit reason when reopening an inadequately remediated finding."""

    reopen_reason: str = Field(..., min_length=5, max_length=2000)
