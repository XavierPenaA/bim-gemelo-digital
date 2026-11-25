"""
Módulo de Simulación IoT y Telemetría Solar en Tiempo Real.
Genera métricas físicas sintéticas basadas en curvas solares gaussianas
y modelos ambientales periódicos.
"""

import math
import random
from datetime import datetime, timezone
from typing import Dict, Any


class IoTSimulator:
    def __init__(self):
        self.accumulated_daily = {}
        self.tick_counter = 0
        self.accumulated_daily_kwh = 42.5
        self.tick_counter = 0

    def simulate_value(self, sensor_type: str, sensor_id: str, hour_float: float):
        if sensor_id not in self.accumulated_daily:
            self.accumulated_daily[sensor_id] = 0.0

        if sensor_type.lower() == 'solar':
            if 6.0 <= hour_float <= 18.5:
                solar_peak_ratio = math.exp(-0.5 * ((hour_float - 13.0) / 3.0) ** 2)
                cloud_noise = random.uniform(0.92, 1.05)
                irradiance = max(0.0, 950.0 * solar_peak_ratio * cloud_noise)
                solar_generation_kw = 24.5 * (irradiance / 1000.0) * 0.975
            else:
                solar_generation_kw = 0.0
            self.accumulated_daily[sensor_id] += (solar_generation_kw / 3600.0)
            return round(solar_generation_kw, 2), "kW", round(self.accumulated_daily[sensor_id], 2)
            
        elif sensor_type.lower() == 'red':
            base_load = 4.2
            activity_factor = math.sin((hour_float - 8.0) / 10.0 * math.pi) * 6.5 if 8.0 <= hour_float <= 18.0 else 0.8
            val = base_load + activity_factor + random.uniform(-0.3, 0.4)
            self.accumulated_daily[sensor_id] += (val / 3600.0)
            return round(val, 2), "kW", round(self.accumulated_daily[sensor_id], 2)
            
        elif sensor_type.lower() == 'clima':
            temp_cycle = math.sin((hour_float - 9.0) / 24.0 * 2 * math.pi)
            return round(20.0 + 6.0 * temp_cycle + random.uniform(-0.2, 0.2), 1), "°C", 0.0
            
        elif sensor_type.lower() == 'iaq':
            # CO2 ppm
            base_co2 = 400
            activity = math.sin((hour_float - 8.0) / 10.0 * math.pi) * 300 if 8.0 <= hour_float <= 18.0 else 20
            return round(base_co2 + activity + random.uniform(-10, 10), 0), "ppm", 0.0
            
        elif sensor_type.lower() == 'mep':
            # Thermal flow or generic MEP
            return round(22.0 + random.uniform(-1, 1), 1), "°C", 0.0
            
        else:
            return round(random.uniform(0, 100), 2), "ud", 0.0
