FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_NUM_THREADS=2
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY model.py train.py predict.py prepare_data.py ./
# Source outside mounts lets an empty mounted data folder initialize offline.
COPY data/freud-75132.txt /opt/corpus/freud-75132.txt
RUN mkdir -p /app/models /app/data
CMD ["python", "train.py"]
