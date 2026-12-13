from fastapi import APIRouter

from app.api.v1 import auth, employee, meta, team_lead

api_router = APIRouter(prefix="/api/v1")
for r in (auth.router, employee.router, team_lead.router, meta.router):
    api_router.include_router(r)
