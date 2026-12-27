"""Run inside the built image with FORCE_IN_MEMORY_DB=true and networking disabled."""
import asyncio
import os
import resource
import time
from pathlib import Path

assert os.environ.get("FORCE_IN_MEMORY_DB") == "true"
started = time.monotonic()
from app.main import app, scheduler
from httpx import AsyncClient


def measure(label):
    print(label, "peak RSS MiB", round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1),
          "elapsed seconds", round(time.monotonic() - started, 2))


async def main():
    await app.router.startup()
    measure("Startup")
    async with AsyncClient(app=app, base_url="http://localhost") as client:
        async def busy():
            return (await client.get("/_internal/activity")).json()["busy"]
        assert not await busy()
        job = scheduler.add_job(lambda: None, "interval", hours=1)
        assert await busy()
        job.remove()
        assert not await busy()
    from reportlab.pdfgen.canvas import Canvas
    from services.document_parser import parse_pdf
    path = Path("/tmp/invoice.pdf")
    pdf = Canvas(str(path))
    pdf.drawString(40, 750, "Invoice INV-123 Total USD 125.50")
    pdf.save()
    result = await parse_pdf(str(path))
    assert "INV-123" in result["content"] and "125.50" in result["content"]
    measure("Invoice")
    await app.router.shutdown()


asyncio.run(main())
