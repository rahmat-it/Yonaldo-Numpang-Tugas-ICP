# Smart BIPV Building Dashboard

Interactive dashboard for the **Smart Integration System for Building Integrated Photovoltaics (BIPV)** assignment:
Energy Management System (EMS), IoT-based monitoring, simulation and control logic.

**Live site:** https://dewocer.github.io/smart-bipv-dashboard/

## About

One shared building model (20 kWp BIPV, 30 kWh battery and EMS) is read by seven disciplines of the
collaborative Green Engineering project. Each discipline has its own view, and all views use the same
simulation, so the groups compare their designs on the same basis.

| View | Content |
|---|---|
| Overview | Live power flow, 24-hour power chart, KPIs, insights and recommended actions |
| Civil Engineering | BIPV placement, dead load and wind load, roof section detail |
| Electrical Engineering | PV sizing, string and inverter check, wiring diagram, energy estimate |
| Mechanical Engineering | Module temperature, ventilated facade, thermal loss |
| Architecture | Layout, colour and transparency, facade visualization |
| Industrial Engineering | Investment, payback, NPV, LCOE, cash flow |
| Informatics Engineering | EMS control logic, battery state of charge, relays, events and alarms |
| Biology | CO2 avoided, life-cycle balance, urban microclimate, biodiversity |

## Features

- Hour-by-hour playback of one day, with the EMS switched on or off
- Adjustable PV array size, battery size and design assumptions
- Insights panel with recommended actions for the selected hour
- Scenario link: copy a link that reopens the same settings
- Save the current view as PDF, and a full-screen presentation mode
- Responsive layout for phone, tablet and desktop

## Files

```
index.html       page structure
css/style.css    layout and styling
js/app.js        simulation model and interface logic
```

The site is static (HTML, CSS and JavaScript only). It needs no server, no build step and no external
libraries. Values marked "assumption" in the dashboard are starting points, not measured data.

## Author

Yonaldo Aldiner Sitorus (NPM 248160011)
Informatics Engineering, Universitas Medan Area

Course: Green Engineering, International Class Program (ICP)
Lecturer: Dr. Syarifah Muthia Putri, S.T., M.T.
