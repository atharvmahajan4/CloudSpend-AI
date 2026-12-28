from datetime import date
from decimal import Decimal
from typing import Annotated
from fastapi import FastAPI, Body
from fastapi.responses import HTMLResponse
from pathlib import Path
from pydantic import BaseModel, Field, model_validator

app = FastAPI(title="CloudSpend license analysis")

class License(BaseModel):
    app: str = Field(min_length=1, max_length=55)
    paid: int = Field(gt=0, le=1000000, strict=True)
    active: int = Field(ge=0, strict=True)
    price: Decimal = Field(ge=0, le=10000000, decimal_places=2)
    renew: date

    @model_validator(mode="after")
    def check(self):
        if self.active > self.paid or not self.app.strip():
            raise ValueError("Invalid license counts or application name")
        return self

@app.post("/api/v1/analyze")
def analyze(items: Annotated[list[License], Body(max_length=25000)]):
    spend = sum((x.price*x.paid for x in items), Decimal(0))
    savings = sum((x.price*(x.paid-x.active) for x in items), Decimal(0))
    return dict(monthly=str(spend), potential=str(savings),
                unused=sum(x.paid-x.active for x in items))

@app.get("/",response_class=HTMLResponse)
def dashboard():
    return Path("dist/index.html").read_text(encoding="utf8").replace('data-api="off"', 'data-api="on"')
from fastapi.responses import FileResponse

# Integrations are off by default. Restrict CLI access to same-origin localhost.
import os
import json
import subprocess
from urllib.request import Request as ModelRequest, urlopen
from fastapi import Request, HTTPException
from integrations import collect

@app.get("/health")
def health():
    return {"status": "ok"}

def local_only(request: Request):
    host = request.headers.get("host", "")
    if (request.url.hostname not in ("127.0.0.1", "localhost")
        or request.headers.get("origin") != "http://" + host
        or request.headers.get("x-cloudspend") != "local"):
        raise HTTPException(403, "Local requests only")

@app.get("/api/v1/options")
def options():
    return {"providers": [p for p in ("AWS","Azure","GCP")
                          if p in os.getenv("CLOUDSPEND_PROVIDERS","").split(",")],
            "model": bool(os.getenv("OLLAMA_MODEL"))}

@app.post("/api/v1/sync/{provider}")
def sync(provider: str, request: Request):
    local_only(request)
    if provider not in options()["providers"]:
        raise HTTPException(403, "Provider disabled")
    try:
        return collect(provider)
    except (ValueError, KeyError, OSError, subprocess.SubprocessError, ArithmeticError):
        raise HTTPException(502, "Check provider CLI login, permissions, billing export and currency.")

class Question(BaseModel):
    question: str = Field(min_length=1,max_length=500)
    summary: str = Field(max_length=3000)

@app.post("/api/v1/ask")
def ask(q: Question, request: Request):
    local_only(request)
    model=os.getenv("OLLAMA_MODEL")
    if not model:
        raise HTTPException(403, "Model disabled")
    body={"model":model,"stream":False,"options":{"temperature":0,"num_predict":350},
          "system":"Explain the supplied billing summary. Use only supplied figures, label estimates, and acknowledge missing data. Never claim to execute changes.",
          "prompt":json.dumps(q.model_dump())}
    try:
        req=ModelRequest("http://127.0.0.1:11434/api/generate",data=json.dumps(body).encode(),headers={"Content-Type":"application/json"})
        with urlopen(req,timeout=60) as result:
            return {"answer":json.load(result)["response"]}
    except (ValueError,KeyError,OSError):
        raise HTTPException(502,"Check that Ollama is running and the configured model is installed.")

@app.get("/{asset}",include_in_schema=False)
def asset(asset: str):
    if asset not in {"ui.css","desk.js","finance.js"}:
        raise HTTPException(404)
    return FileResponse(Path("dist") / asset)
