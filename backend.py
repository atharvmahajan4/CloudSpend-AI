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
from fastapi.staticfiles import StaticFiles
app.mount('/', StaticFiles(directory='dist'))
