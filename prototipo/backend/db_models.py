import uuid
from sqlalchemy import (
    Column,
    String,
    Integer,
    Float,
    DateTime,
    ForeignKey,
    JSON,
    Uuid,
    Boolean,
    Index,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from database import Base, utc_now_naive


class User(Base):
    __tablename__ = "users"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(String, default="VIEWER")  # ADMIN or VIEWER
    created_at = Column(DateTime, default=utc_now_naive)

    models = relationship("Model", back_populates="uploader")


class Model(Base):
    __tablename__ = "models"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, nullable=False)
    description = Column(String)
    ifc_file_path = Column(String)
    frag_file_path = Column(String)
    upload_date = Column(DateTime, default=utc_now_naive)
    uploaded_by = Column(Uuid(as_uuid=True), ForeignKey("users.id"))

    uploader = relationship("User", back_populates="models")
    sensor_links = relationship("ModelSensorLink", back_populates="model", cascade="all, delete-orphan")


class Sensor(Base):
    __tablename__ = "sensors"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    sensor_code = Column(String, unique=True, index=True, nullable=False)
    type = Column(String, nullable=False)
    description = Column(String)
    status = Column(String, default="ACTIVO")
    protocol = Column(String, default="MQTT")
    endpoint = Column(String, default="broker.hivemq.com")
    port = Column(Integer, default=1883)
    topic_or_path = Column(String, nullable=True)
    unit = Column(String, default="kW")
    json_path = Column(String, default="value")
    poll_interval = Column(Integer, default=5)

    # TLS, Credentials, and ThingsBoard / Dynamic IoT
    use_tls = Column(Boolean, default=False)
    username_or_token = Column(String, nullable=True)
    password = Column(String, nullable=True)
    device_id = Column(String, nullable=True)
    selected_keys = Column(JSON, nullable=True)

    # Bidirectional Actuators (Downlink)
    is_actuator = Column(Boolean, default=False)
    command_topic = Column(String, nullable=True)
    supported_commands = Column(JSON, nullable=True)
    metric_profile = Column(JSON, nullable=True)

    links = relationship("ModelSensorLink", back_populates="sensor", cascade="all, delete-orphan")


class RuleAutomation(Base):
    __tablename__ = "rule_automations"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String, nullable=False)
    enabled = Column(Boolean, default=True)

    # Condition (IF)
    trigger_sensor_code = Column(String, nullable=False)
    metric_key = Column(String, default="value")
    operator = Column(String, default=">")
    threshold_value = Column(Float, nullable=False)

    # Analytical Evaluation Mode
    evaluation_mode = Column(String, default="REALTIME_THRESHOLD")
    forecast_horizon_hours = Column(Float, default=0.25)
    drift_sensitivity = Column(Float, default=3.0)

    # Action (THEN)
    action_type = Column(String, default="ALERT_AND_COMMAND")
    alert_severity = Column(String, default="AVISO")
    alert_message = Column(String, nullable=False)

    # Downlink MQTT command
    target_device_id = Column(String, nullable=True)
    command_method = Column(String, nullable=True)
    command_params = Column(JSON, nullable=True)

    cooldown_seconds = Column(Integer, default=20)
    last_triggered_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utc_now_naive)


class ModelSensorLink(Base):
    __tablename__ = "model_sensor_links"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_id = Column(Uuid(as_uuid=True), ForeignKey("models.id"), nullable=False)
    sensor_id = Column(Uuid(as_uuid=True), ForeignKey("sensors.id"), nullable=False)
    ifc_global_id = Column(String, nullable=False)
    coordinates = Column(JSON, nullable=True)

    model = relationship("Model", back_populates="sensor_links")
    sensor = relationship("Sensor", back_populates="links")


class BimAsset(Base):
    __tablename__ = "bim_assets"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    element_guid = Column(String, index=True, nullable=False)
    express_id = Column(Integer, nullable=True)
    model_id = Column(Uuid(as_uuid=True), ForeignKey("models.id"), nullable=True)
    name = Column(String, nullable=False)
    category = Column(String, default="IfcBuildingElement")
    origin_space = Column(String, default="General")
    current_space = Column(String, default="General")
    status = Column(String, default="DISPONIBLE")
    assigned_to = Column(String, nullable=True)
    notes = Column(String, nullable=True)

    position_x = Column(Float, nullable=True)
    position_y = Column(Float, nullable=True)
    position_z = Column(Float, nullable=True)

    original_position_x = Column(Float, nullable=True)
    original_position_y = Column(Float, nullable=True)
    original_position_z = Column(Float, nullable=True)

    dimensions = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=utc_now_naive)
    updated_at = Column(DateTime, default=utc_now_naive, onupdate=utc_now_naive)


class AssetHistory(Base):
    __tablename__ = "asset_history"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id = Column(Uuid(as_uuid=True), ForeignKey("bim_assets.id"), nullable=False)
    action_type = Column(String, nullable=False)
    description = Column(String, nullable=False)
    from_space = Column(String, nullable=True)
    to_space = Column(String, nullable=True)
    from_status = Column(String, nullable=True)
    to_status = Column(String, nullable=True)
    position_x = Column(Float, nullable=True)
    position_y = Column(Float, nullable=True)
    position_z = Column(Float, nullable=True)
    assigned_to = Column(String, nullable=True)
    notes = Column(String, nullable=True)
    created_at = Column(DateTime, default=utc_now_naive)

    asset = relationship("BimAsset", backref="history_entries", cascade="all, delete")


class TelemetryRecord(Base):
    __tablename__ = "telemetry_records"
    __table_args__ = (
        Index("ix_telemetry_sensor_metric_ts", "sensor_code", "metric_key", "timestamp"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    sensor_code = Column(String, index=True, nullable=False)
    metric_key = Column(String, index=True, default="value")
    value = Column(Float, nullable=False)
    unit = Column(String, nullable=True)
    timestamp = Column(DateTime, default=utc_now_naive, index=True)


class TelemetryForecast(Base):
    __tablename__ = "telemetry_forecasts"
    __table_args__ = (
        UniqueConstraint("sensor_code", "metric_key", "forecast_timestamp", name="uq_forecast_sensor_metric_ts"),
        Index("ix_forecast_lookup", "sensor_code", "metric_key", "forecast_timestamp"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    sensor_code = Column(String, index=True, nullable=False)
    metric_key = Column(String, index=True, default="value")
    forecast_timestamp = Column(DateTime, index=True, nullable=False)
    predicted_value = Column(Float, nullable=False)
    confidence_lower = Column(Float, nullable=True)
    confidence_upper = Column(Float, nullable=True)
    model_name = Column(String, default="XGBOOST_WEATHER_AWARE_SOTA")
    generated_at = Column(DateTime, default=utc_now_naive)


class PreventiveAnomaly(Base):
    __tablename__ = "preventive_anomalies"

    id = Column(Integer, primary_key=True, autoincrement=True)
    sensor_code = Column(String, index=True, nullable=False)
    metric_key = Column(String, index=True, default="value")
    anomaly_score = Column(Float, nullable=False)
    anomaly_type = Column(String, nullable=False)
    severity = Column(String, default="AVISO")
    description = Column(String, nullable=False)
    detected_at = Column(DateTime, default=utc_now_naive, index=True)
    status = Column(String, default="PENDIENTE")


class TelemetryAggregate(Base):
    """Regularly downsampled time-series buckets (15min / 1h / 1d)."""
    __tablename__ = "telemetry_aggregates"
    __table_args__ = (
        UniqueConstraint("sensor_code", "metric_key", "bucket_interval", "bucket_start", name="uq_telemetry_agg_bucket"),
        Index("ix_agg_lookup", "sensor_code", "metric_key", "bucket_interval", "bucket_start"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    sensor_code = Column(String, index=True, nullable=False)
    metric_key = Column(String, index=True, default="value")
    bucket_interval = Column(String, index=True, default="15min")
    bucket_start = Column(DateTime, index=True, nullable=False)
    avg_value = Column(Float, nullable=False)
    min_value = Column(Float, nullable=False)
    max_value = Column(Float, nullable=False)
    std_value = Column(Float, nullable=True)
    sample_count = Column(Integer, default=1)


class MLModelRegistry(Base):
    """Formal MLOps governance registry for trained forecasting models and artifacts."""
    __tablename__ = "ml_models_registry"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    model_name = Column(String, nullable=False)
    sensor_code = Column(String, index=True, nullable=False)
    metric_key = Column(String, index=True, default="value")
    algorithm = Column(String, default="XGBOOST_WEATHER_AWARE_SOTA")
    hyperparameters = Column(JSON, nullable=True)
    features_list = Column(JSON, nullable=True)
    metrics = Column(JSON, nullable=True)
    artifact_path = Column(String, nullable=True)
    training_start = Column(DateTime, nullable=True)
    training_end = Column(DateTime, nullable=True)
    sample_count = Column(Integer, default=0)
    status = Column(String, default="ACTIVE")
    trained_at = Column(DateTime, default=utc_now_naive)


class MLForecastEvaluation(Base):
    """Ground-truth verification comparing past forecasts against observed sensor readings."""
    __tablename__ = "ml_forecast_evaluations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    forecast_id = Column(Integer, ForeignKey("telemetry_forecasts.id", ondelete="SET NULL"), nullable=True)
    sensor_code = Column(String, index=True, nullable=False)
    metric_key = Column(String, index=True, default="value")
    target_timestamp = Column(DateTime, index=True, nullable=False)
    predicted_value = Column(Float, nullable=False)
    actual_value = Column(Float, nullable=False)
    error_abs = Column(Float, nullable=False)
    error_sq = Column(Float, nullable=False)
    evaluated_at = Column(DateTime, default=utc_now_naive)
