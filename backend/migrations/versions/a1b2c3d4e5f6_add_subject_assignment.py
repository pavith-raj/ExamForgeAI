"""add_subject_assignment

Revision ID: a1b2c3d4e5f6
Revises: 3d1585ebbf92
Create Date: 2026-12-31 17:05:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a1b2c3d4e5f6"
down_revision: str | Sequence[str] | None = "3d1585ebbf92"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "subject_assignment",
        sa.Column("subject_id", sa.Uuid(), nullable=False),
        sa.Column("lecturer_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["lecturer_id"], ["app_user.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["subject_id"], ["subject.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("subject_id", "lecturer_id"),
    )
    op.create_index(
        op.f("ix_subject_assignment_lecturer_id"),
        "subject_assignment",
        ["lecturer_id"],
        unique=False,
    )
    op.execute(
        """
        INSERT INTO subject_assignment (subject_id, lecturer_id)
        SELECT s.id, s.owner_id
        FROM subject s
        JOIN app_user u ON u.id = s.owner_id
        WHERE u.role = 'LECTURER'
        ON CONFLICT DO NOTHING
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_subject_assignment_lecturer_id"), table_name="subject_assignment")
    op.drop_table("subject_assignment")
