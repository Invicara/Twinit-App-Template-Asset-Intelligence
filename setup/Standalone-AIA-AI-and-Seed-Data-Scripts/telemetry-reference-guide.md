# Building Telemetry Reference Guide

## Temperature Readings

### Comfortable Ranges (ASHRAE Standard 55)
- **Office spaces (Open Office, Executive Suite):** 20-24°C (68-75°F) — optimal productivity range
- **Meeting rooms:** 20-23°C — slightly cooler due to higher occupancy density
- **Common areas (Lobby, Cafeteria):** 20-24°C — same comfort standard
- **Server rooms (ASHRAE TC 9.9):** 18-27°C recommended, 20-25°C optimal — cooling is critical

### Anomaly Thresholds
- **Below 18°C:** Heating system failure or misconfiguration. Occupants will report discomfort.
- **Above 26°C in offices:** Cooling system underperforming. Productivity drops ~2% per degree above 25°C.
- **Above 30°C in server rooms:** Critical alert. Risk of hardware thermal throttling or shutdown.
- **Rapid change (>3°C in 1 hour):** Indicates HVAC cycling issue, stuck damper, or sudden load change.

### Seasonal Considerations
- Summer: Higher cooling demand, baseline drifts upward. Monitor for chiller capacity limits.
- Winter: Heating demand increases, watch for cold spots near external walls.
- Transition seasons: HVAC switchover between heating/cooling modes can cause temporary instability.

## CO2 Readings (ASHRAE Standard 62.1)

### Concentration Levels
- **Outdoor baseline:** ~400-420 ppm
- **Good indoor air quality:** 400-800 ppm — adequate ventilation
- **Acceptable:** 800-1000 ppm — ventilation is marginal, consider increasing fresh air
- **Concerning:** 1000-1500 ppm — poor ventilation, occupants may experience drowsiness and reduced concentration
- **Poor:** 1500-2000 ppm — inadequate ventilation, headaches and fatigue likely
- **Hazardous:** >5000 ppm — immediate health risk, requires urgent action

### Interpretation
- CO2 is a proxy for occupancy and ventilation effectiveness.
- Rising CO2 in a meeting room indicates the room is occupied and fresh air supply may be insufficient.
- CO2 levels should drop within 30-60 minutes after a room is vacated if ventilation is working correctly.
- Persistent high CO2 (>1000 ppm) in an unoccupied space suggests a ventilation fault.

## Humidity Readings (ASHRAE Standard 55)

### Comfortable Ranges
- **Optimal comfort zone:** 30-60% relative humidity
- **Ideal for offices:** 40-55% RH
- **Server rooms:** 40-55% RH (ASHRAE TC 9.9) — too low causes static discharge risk, too high causes condensation

### Risk Thresholds
- **Below 30%:** Static electricity risk (dangerous for electronics), dry skin, respiratory irritation
- **Below 20%:** Severe static risk, wooden fixtures may crack, significant occupant discomfort
- **Above 60%:** Mold growth risk begins, condensation on cold surfaces
- **Above 70%:** Active mold growth likely within 48-72 hours, corrosion risk for metal components

## Pressure Readings (HVAC Systems)

### Normal Operating Ranges
- **HVAC chiller/condenser line pressure:** 12-18 PSI typical operating range
- **Baseline for our system:** ~15 PSI with ±0.5 PSI normal variance

### Anomaly Interpretation
- **Sudden drop (>2 PSI below baseline):** Possible refrigerant leak, valve failure, or pipe rupture
- **Gradual decline over days:** Slow leak or filter clogging reducing flow
- **Spike above 18 PSI:** Possible blockage, failing compressor, or thermal expansion issue
- **Sustained high pressure:** Condenser fouling or insufficient heat rejection — schedule maintenance

## Electricity Readings

### Unit Convention
- The `val` field on every `ElectricityReading` is the **hourly average demand in kilowatts (kW)**. Because each reading covers a 1-hour bucket, the same number also equals the **kilowatt-hours (kWh) consumed during that hour** (45 kW sustained for 1 hour = 45 kWh).
- For **daily kWh** → sum the hourly values for the day (`aggregation: "daily_sum"`).
- For **peak demand (kW)** → take the maximum hourly value (`aggregation: "daily_max"`).
- For **average load (kW)** → take the mean hourly value (`aggregation: "daily_mean"`).
- For **billing cost** → daily kWh × tariff. Assume **£0.28/kWh** UK commercial average (2026) unless the user specifies otherwise.

### Building Setup
This building has three electricity meters arranged in a main + sub-meter hierarchy. All three live physically in the Plant Room (Basement, Central Core):

- **Main Building Meter — EM-MAIN-01** — whole-building demand at the main switch. Captures everything: HVAC plant, lighting, plug loads, server room, vertical transport, lobby, etc.
- **North Wing Sub-Meter — EM-NW-01** — North Wing tenant loads only.
- **South Wing Sub-Meter — EM-SW-01** — South Wing tenant loads only.

The difference between EM-MAIN-01 and (EM-NW-01 + EM-SW-01) represents **central loads**: HVAC plant, lobby, common areas, server room, lifts. In this building that gap is typically around 30 kW of baseline demand plus HVAC swing.

### Typical Demand Ranges
| Meter | Off-Peak (nights / weekends) | Normal Workday | Peak (10am-4pm weekdays) |
|---|---|---|---|
| EM-MAIN-01 (whole building) | 30-55 kW | 80-130 kW | 100-160 kW |
| EM-NW-01 (North Wing sub) | 6-12 kW | 25-40 kW | 30-50 kW |
| EM-SW-01 (South Wing sub) | 6-12 kW | 25-40 kW | 30-50 kW |

### Daily and Weekly Patterns
- **Weekday daytime (8am-6pm):** ~1.5× baseline — peak occupancy and equipment usage.
- **Weekday evening (6pm-12am):** ~0.7× baseline — reduced occupancy, lights and HVAC scaling down.
- **Overnight (12am-6am):** ~0.4× baseline — minimum load (servers, security, base HVAC, refrigeration).
- **Weekends (all hours):** ~0.6× of the equivalent weekday hour — closed offices, reduced HVAC.

### Anomaly Indicators
- **After-hours spike (>50% above expected for that hour):** Possible HVAC scheduling fault, lights left on, or unauthorised after-hours occupancy. Cross-check with access control logs.
- **Weekend daytime spike:** Often indicates HVAC running on a weekday schedule, BMS controller drift, or a special event. Check BMS schedule programming.
- **Sub-meter total exceeds main meter:** Sensor calibration error or main-meter undercount. Schedule meter verification.
- **Daily total >130% of 30-day rolling average:** Investigate weather event (heatwaves drive chiller load), new equipment, or fault.
- **Daily total <60% of 30-day rolling average:** Likely public holiday or HVAC fault (under-cooling). Verify occupancy assumptions before raising a ticket.

### Energy KPIs
- **Daily kWh:** sum of all hourly values for a day. Multiply by tariff for daily cost.
- **Peak Demand (kW):** max hourly value within the period. Some commercial tariffs charge a separate demand fee on peak.
- **Load Factor:** average demand ÷ peak demand. Higher is better (more level usage). Office buildings typically run 0.4-0.6.
- **Weekend-to-Weekday Ratio:** weekend daily kWh ÷ weekday daily kWh. Should be ~0.6 in a well-managed building. A value approaching 1.0 indicates HVAC running on a weekday schedule at weekends.

## Cross-Sensor Analysis Patterns

### High CO2 + High Temperature
Indicates an overcrowded space with insufficient ventilation. The HVAC system cannot handle the heat load from occupants while also providing adequate fresh air. Actions: increase ventilation rate, check AHU damper positions.

### Low Pressure + High Server Room Temperature
Suggests the chiller is losing capacity — possibly a refrigerant leak. The reduced cooling capacity causes the server room temperature to rise. This is a priority maintenance issue.

### High Humidity + Normal Temperature
The cooling coil may not be dehumidifying effectively, or there is a moisture source (leak, open window in humid weather). Check drain pans and coil condition.

### Rapid Temperature Swings
Short cycling of the HVAC system — the system turns on, overshoots the setpoint, turns off, temperature drops, repeats. Usually caused by an oversized unit, faulty thermostat, or incorrect dead-band settings.

### Electricity Spike + High Outdoor Temperature
Heatwave-driven chiller load. The compressors are working harder to reject heat, which shows up as a step change in EM-MAIN-01 baseline without a matching change in sub-meters. Expected during summer extremes; persistent without a temperature explanation suggests a chiller efficiency loss.

### Electricity Spike Without HVAC or Occupancy Change
Often a plug-load issue — equipment left on, server room cooling failure causing IT load increase, or a tenant having unannounced after-hours usage. Cross-reference EM-NW-01 vs EM-SW-01 to isolate which wing.

## Sensor Data Parameters (Seed Data Configuration)

### Reading Generation Model

The generator is deterministic: every reading is a function of `(sensorId, calendar hour)` only, so reseeds and rolling reads always see the same value for the same hour. Values for non-electricity sensors are `base + occupancyEffect + seeded_noise + anomaly`, clamped to the physical bounds in the table below. Co-located sensors share the same occupancy signal (e.g. temperature and CO2 in Meeting Room 1 rise and fall together).

| Measurement | Baseline | Occupancy Effect (at full occupancy) | Noise (±) | Physical Bounds (clamped) |
|---|---|---|---|---|
| Temperature | 22°C | +3°C | 1.0°C | 16 – 30°C |
| CO2 | 400 ppm | +500 ppm | 80 ppm | 400 – 1500 ppm |
| Humidity | 50% | −8% (HVAC dehumidifies) | 5% | 25 – 75% |
| Pressure | 15 PSI | 0 (roughly flat) | 0.4 PSI | 12 – 18 PSI |

Occupancy is a deterministic per-space daily/weekly curve: high (08:00–18:00 weekdays), shoulder (06:00–08:00 and 18:00–21:00), low overnight and weekends. Server Room and Plant Room are always lightly occupied (24/7 technical spaces). Lobby and Cafeteria have their own opening / lunch-peak shapes.

### Electricity Meters (sub-meter-first + central plant)

| Meter | Driver | Typical Hourly Range | Physical Bounds (clamped) |
|---|---|---|---|
| EM-NW-01 (North Wing sub-meter) | North-Wing tenant occupancy (Meeting Room 1, Open Office Floor 2, Executive Suite) | ~7 – 37 kW | 0 – 160 kW |
| EM-SW-01 (South Wing sub-meter) | South-Wing tenant occupancy (Meeting Room 2, Open Office Floor 1, Cafeteria) | ~7 – 37 kW | 0 – 160 kW |
| EM-MAIN-01 (whole building) | EM-NW-01 + EM-SW-01 + central plant load | ~20 – 110 kW (monthly peak ~145 kW) | 0 – 160 kW |

The central plant load (HVAC, lobby, server room cooling, lifts, common areas) is always positive, so **EM-MAIN-01 always exceeds EM-NW-01 + EM-SW-01 every hour by construction** — not on average. Sub-meters cover tenant loads only; the residual on EM-MAIN-01 is central plant.

### Curated Anomalies (Recurring Cadence)

Anomalies are deterministic and placed on a wall-clock cadence so a recent occurrence is always inside any rolling read window across the whole runway. Use them to validate alert / anomaly-detection prompts:

| Sensor | Cadence | When | Magnitude | Storyline |
|---|---|---|---|---|
| CO2-SW-MR2 | Weekly | Monday 09:00 | +450 ppm | All-hands meeting fills Meeting Room 2 |
| TS-C-SERVER | Weekly | Friday 15:00 | +4°C | Server room cooling under afternoon load |
| HUM-SW-OF1 | Weekly | Wednesday 11:00 | −15% | Open Office Floor 1 HVAC dehumidifier cycle |
| EM-MAIN-01 | Monthly | Day 15, 14:00 | +40 kW | High-load equipment / commissioning peak |

### Data Coverage (rolling window)

- All sensors carry hourly readings across a wide window anchored to seed-time: **~90 days back through ~365 days forward** (configurable via `input.daysBack` / `input.daysForward`).
- At read time the chart tool surfaces only rows with `_ts <= now`, so the rolling window stays current with the calendar for ~12 months without reseeding.
- Per-sensor row count: ~10,920 readings (455 days × 24h); total ~120,000 across 11 sensor points.
