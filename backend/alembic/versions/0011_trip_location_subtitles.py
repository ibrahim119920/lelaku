"""trip location subtitles

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op


revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("trips", sa.Column("origin_subtitle", sa.String(length=500), nullable=True))
    op.add_column("trips", sa.Column("destination_subtitle", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("trips", "destination_subtitle")
    op.drop_column("trips", "origin_subtitle")
