from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, field_validator


class SensorBase(BaseModel):
    sensor_code: str
    type: str
    description: Optional[str] = None
    status: Optional[str] = "ACTIVO"
    protocol: Optional[str] = "MQTT"
    endpoint: Optional[str] = "broker.hivemq.com"
    port: Optional[int] = 1883
    topic_or_path: Optional[str] = None
    unit: Optional[str] = "kW"
    json_path: Optional[str] = "value"
    poll_interval: Optional[int] = 5
    use_tls: Optional[bool] = False
    username_or_token: Optional[str] = None
    password: Optional[str] = None
    device_id: Optional[str] = None
    selected_keys: Optional[List[str]] = None
    is_actuator: Optional[bool] = False
    command_topic: Optional[str] = None
    supported_commands: Optional[List[str]] = None
    metric_profile: Optional[Dict[str, Any]] = None


class SensorCreate(SensorBase):
    pass


class SensorStatusUpdate(BaseModel):
    status: str


class SensorResponse(SensorBase):
    model_config = ConfigDict(from_attributes=True)
    id: UUID

    @field_validator("password", mode="before")
    @classmethod
    def mask_password(cls, _v: Any) -> Optional[str]:
        return None


class UnifiedTelemetryIngestRequest(BaseModel):
    sensor_code: str
    timestamp: Optional[str] = None
    metrics: Optional[Dict[str, Any]] = None
    states: Optional[Dict[str, Any]] = None
    value: Optional[float] = None
    unit: Optional[str] = None


class UnifiedTelemetryIngestResponse(BaseModel):
    status: str = "success"
    sensor_code: str
    stored_metrics_count: int
    evaluated_rules_count: int
    triggered_alerts: List[Dict[str, Any]] = []


class WeatherDataPoint(BaseModel):
    time: str
    temperature_2m: float
    relative_humidity_2m: float
    direct_radiation: float
    diffuse_radiation: float
    precipitation_probability: float
    cloud_cover: float


class WeatherForecastResponse(BaseModel):
    location: str = "Campus Central - Edificación BIM"
    latitude: float = -2.9001
    longitude: float = -79.0059
    forecast_hours: int = 24
    data: List[WeatherDataPoint] = []


class PredictiveForecastRequest(BaseModel):
    sensor_code: str
    metric_key: str = "value"
    horizon_hours: int = 6
    cadence: Optional[str] = None
    include_weather_exogenous: Optional[bool] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    force_retrain: bool = False


class ForecastPoint(BaseModel):
    timestamp: str
    predicted: float
    ci_lower: Optional[float] = None
    ci_upper: Optional[float] = None


class PredictiveForecastResponse(BaseModel):
    sensor_code: str
    metric_key: str
    model_used: str
    cadence: Optional[str] = "15min"
    domain_type: Optional[str] = None
    weather_correlation_active: bool = False
    anchor_timestamp: Optional[str] = None
    retrain_reason: Optional[str] = None
    data_lineage: Optional[Dict[str, Any]] = None
    training_sample_count: Optional[int] = None
    metrics: Optional[Dict[str, Any]] = None
    feature_importances: Optional[Dict[str, float]] = None
    evaluation_summary: Optional[Dict[str, Any]] = None
    forecast_points: List[ForecastPoint] = []
    exogenous_summary: Optional[Dict[str, Any]] = None
    suggested_actions: Optional[List[Dict[str, Any]]] = None


class PreventiveAnomalyItem(BaseModel):
    id: int
    sensor_code: str
    metric_key: str
    anomaly_score: float
    anomaly_type: str
    severity: str
    description: str
    detected_at: str
    status: str


class PreventiveAnomaliesResponse(BaseModel):
    summary: Dict[str, int]
    anomalies: List[PreventiveAnomalyItem] = []


class RuleAutomationBase(BaseModel):
    name: str
    enabled: bool = True
    trigger_sensor_code: str
    metric_key: str = "value"
    operator: str = ">"
    threshold_value: float
    evaluation_mode: Optional[str] = "REALTIME_THRESHOLD"
    forecast_horizon_hours: Optional[float] = 0.25
    drift_sensitivity: Optional[float] = 3.0
    action_type: str = "ALERT_AND_COMMAND"
    alert_severity: str = "AVISO"
    alert_message: str
    target_device_id: Optional[str] = None
    command_method: Optional[str] = None
    command_params: Optional[Any] = None
    cooldown_seconds: int = 20


class RuleAutomationCreate(RuleAutomationBase):
    pass


class RuleAutomationUpdate(BaseModel):
    name: Optional[str] = None
    enabled: Optional[bool] = None
    trigger_sensor_code: Optional[str] = None
    metric_key: Optional[str] = None
    operator: Optional[str] = None
    threshold_value: Optional[float] = None
    evaluation_mode: Optional[str] = None
    forecast_horizon_hours: Optional[float] = None
    drift_sensitivity: Optional[float] = None
    action_type: Optional[str] = None
    alert_severity: Optional[str] = None
    alert_message: Optional[str] = None
    target_device_id: Optional[str] = None
    command_method: Optional[str] = None
    command_params: Optional[Any] = None
    cooldown_seconds: Optional[int] = None


class RuleAutomationResponse(RuleAutomationBase):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    last_triggered_at: Optional[datetime] = None
    created_at: datetime


class ThingsBoardLoginRequest(BaseModel):
    host: str = "https://thingsboard.cloud"
    username: str
    password: str


class ThingsBoardDevicesRequest(BaseModel):
    host: str = "https://thingsboard.cloud"
    token: str


class ThingsBoardKeysRequest(BaseModel):
    host: str = "https://thingsboard.cloud"
    token: str
    device_id: str


class ThingsBoardLatestRequest(BaseModel):
    host: str = "https://thingsboard.cloud"
    token: str
    device_id: str
    keys: List[str]


class MQTTTestRequest(BaseModel):
    host: str
    port: int = 1883
    use_tls: bool = False
    username: Optional[str] = None
    password: Optional[str] = None


class MQTTSniffRequest(BaseModel):
    host: str = "broker.hivemq.com"
    port: int = 1883
    use_tls: bool = False
    username: Optional[str] = None
    password: Optional[str] = None
    topic: str


class BatchSensorCreateItem(BaseModel):
    sensor_code: str
    type: str = "Clima"
    description: Optional[str] = None
    protocol: str = "MQTT"
    endpoint: str = "broker.hivemq.com"
    port: int = 1883
    topic_or_path: str
    unit: str = ""
    json_path: str = "value"


class BatchSensorCreateRequest(BaseModel):
    sensors: List[BatchSensorCreateItem]


class TelemetryHistoryItem(BaseModel):
    timestamp: str
    value: float


class TelemetryHistoryResponse(BaseModel):
    sensor_code: str
    metric_key: str
    unit: Optional[str] = ""
    count: int = 0
    min: float = 0.0
    max: float = 0.0
    avg: float = 0.0
    current: float = 0.0
    points: List[TelemetryHistoryItem] = []


class BIQueryRequest(BaseModel):
    sensor_codes: List[str] = []
    metric_keys: Optional[List[str]] = None
    time_range: str = "24h"
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    aggregation: str = "raw"


class BIQueryKPI(BaseModel):
    sensor_code: str
    metric_key: Optional[str] = None
    series_key: Optional[str] = None
    name: str
    type: str = ""
    unit: str = ""
    current: float = 0.0
    avg: float = 0.0
    min: float = 0.0
    max: float = 0.0
    count: int = 0


class BIQueryResponse(BaseModel):
    time_range: str
    total_records: int
    sensors_count: int
    kpis: List[BIQueryKPI] = []
    timestamps: List[str] = []
    series: Dict[str, List[Optional[float]]] = {}
    tabular: List[Dict[str, Any]] = []


class ModelBase(BaseModel):
    name: str
    description: Optional[str] = None
    ifc_file_path: Optional[str] = None
    frag_file_path: Optional[str] = None


class ModelCreate(ModelBase):
    pass


class ModelResponse(ModelBase):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    upload_date: datetime
    ifc_size_mb: Optional[float] = None
    frag_size_mb: Optional[float] = None
    compression_pct: Optional[float] = None
    has_frag: Optional[bool] = False


class BindingBase(BaseModel):
    model_id: UUID
    sensor_id: UUID
    ifc_global_id: str
    coordinates: Optional[Dict[str, Any]] = None


class BindingCreate(BindingBase):
    pass


class BindingResponse(BindingBase):
    model_config = ConfigDict(from_attributes=True)
    id: UUID


class AssetBase(BaseModel):
    element_guid: str
    express_id: Optional[int] = None
    model_id: Optional[UUID] = None
    name: str
    category: Optional[str] = "IfcBuildingElement"
    origin_space: Optional[str] = "General"
    current_space: Optional[str] = "General"
    status: Optional[str] = "DISPONIBLE"
    assigned_to: Optional[str] = None
    notes: Optional[str] = None
    position_x: Optional[float] = None
    position_y: Optional[float] = None
    position_z: Optional[float] = None
    original_position_x: Optional[float] = None
    original_position_y: Optional[float] = None
    original_position_z: Optional[float] = None
    dimensions: Optional[Dict[str, Any]] = None


class AssetCreate(AssetBase):
    pass


class AssetUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    origin_space: Optional[str] = None
    current_space: Optional[str] = None
    status: Optional[str] = None
    assigned_to: Optional[str] = None
    notes: Optional[str] = None
    position_x: Optional[float] = None
    position_y: Optional[float] = None
    position_z: Optional[float] = None
    original_position_x: Optional[float] = None
    original_position_y: Optional[float] = None
    original_position_z: Optional[float] = None
    dimensions: Optional[Dict[str, Any]] = None


class AssetResponse(AssetBase):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class AssetHistoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    asset_id: UUID
    action_type: str
    description: str
    from_space: Optional[str] = None
    to_space: Optional[str] = None
    from_status: Optional[str] = None
    to_status: Optional[str] = None
    position_x: Optional[float] = None
    position_y: Optional[float] = None
    position_z: Optional[float] = None
    assigned_to: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime


class HistoricalBatchImportRequest(BaseModel):
    rows: List[Dict[str, Any]]
    unit: Optional[str] = ""
    auto_sync_lake: bool = True
    create_if_missing: bool = True


class HistoricalBatchImportResponse(BaseModel):
    status: str
    sensor_code: str
    rows_received: int
    rows_skipped: int
    records_inserted: int
    duplicates_skipped: int
    metrics_discovered: List[str] = []
    start_timestamp: Optional[str] = None
    end_timestamp: Optional[str] = None
    duration_days: float = 0.0
    lake_synced: bool = False
    lake_summary: Optional[Dict[str, Any]] = None
