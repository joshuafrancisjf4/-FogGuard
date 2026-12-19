
import { useState } from 'react'

import Sidebar from './components/Sidebar'
import Dashboard from './pages/Dashboard'
import WeatherMap from './components/WeatherMap'
import JourneySimulator from './pages/JourneySimulator'
import AIFogInsights from './pages/AIFogInsights'
import RouteMonitor from './pages/RouteMonitor'
import AlertCentre from './pages/AlertCentre'

export default function App() {
  const [page, setPage] = useState('dashboard')

  const [route, setRoute] = useState({
    from: null,
    to: null,
  })

  const [routeCheckpoints, setRouteCheckpoints] = useState([])

  return (
    <div className="app">
      <Sidebar page={page} onNavigate={setPage} />

      <main className="main">
        {page === 'dashboard' && <Dashboard />}

        {page === 'map' && (
          <WeatherMap
            route={route}
            onRouteChange={setRoute}
            routeCheckpoints={routeCheckpoints}
            onCheckpointsChange={setRouteCheckpoints}
          />
        )}

        {page === 'simulator' && <JourneySimulator />}

        {page === 'assistant' && (
          <AIFogInsights
            route={route}
            onRouteChange={setRoute}
            routeCheckpoints={routeCheckpoints}
          />
        )}

        {page === 'routes' && (
          <RouteMonitor
            route={route}
            routeCheckpoints={routeCheckpoints}
          />
        )}

        {page === 'alerts' && (
          <AlertCentre
            route={route}
            routeCheckpoints={routeCheckpoints}
          />
        )}
      </main>
    </div>
  )
}
