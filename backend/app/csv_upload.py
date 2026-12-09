import csv
import io

from fastapi import HTTPException, UploadFile


async def read_csv_upload(file: UploadFile) -> csv.DictReader:
    """Legge un CSV caricato in UTF-8 (con o senza BOM); altrimenti 400."""
    try:
        content = (await file.read()).decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(400, "File non valido: usare un CSV con codifica UTF-8")
    return csv.DictReader(io.StringIO(content))
