from fastapi import APIRouter

from services import analytics_service
from utils.dependencies import AdminUser, AnyUser, DbSession

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get("/dashboard")
def get_dashboard(db: DbSession, user: AnyUser):
    """Counts for the dashboard. Doctors receive their own numbers, without revenue."""
    return analytics_service.get_dashboard_counts(db, user)


@router.get("")
def get_analytics(db: DbSession, user: AdminUser):
    """All reports, each with the SQL or MongoDB query that produced it."""
    return analytics_service.get_analytics(db)
