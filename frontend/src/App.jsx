import { useState } from 'react'
import Sidebar from './components/Sidebar'
import Dashboard from './pages/Dashboard'
import Placeholder from './pages/Placeholder'

export default function App() {
  const [page, setPage] = useState('dashboard')

  return (
    <div className="app">
      <Sidebar page={page} onNavigate={setPage} />
      <main className="main">
        {page === 'dashboard' && <Dashboard />}
        {page === 'map' && <Placeholder title="Weather Map" />}
        {page === 'routes' && <Placeholder title="Route Monitor" />}
        {page === 'assistant' && <Placeholder title="AI Assistant" />}
        {page === 'alerts' && <Placeholder title="Alert Centre" />}
      </main>
    </div>
  )
}