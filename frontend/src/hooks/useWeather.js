
import { useEffect, useState, useCallback } from 'react'
import { fetchWeather } from '../services/weatherApi'

export function useWeather(location) {
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null,
  })

  const [reloadKey, setReloadKey] = useState(0)

  const retry = useCallback(() => {
    setReloadKey((k) => k + 1)
  }, [])

  useEffect(() => {
    if (!location) return

    const controller = new AbortController()

    setState({
      status: 'loading',
      data: null,
      error: null,
    })

    fetchWeather(
      location.latitude,
      location.longitude,
      controller.signal
    )
      .then((data) => {
        setState({
          status: 'success',
          data,
          error: null,
        })
      })
      .catch((err) => {
        if (err.name === 'AbortError') return

        setState({
          status: 'error',
          data: null,
          error: err.message || 'Something went wrong.',
        })
      })

    return () => controller.abort()
  }, [location?.latitude, location?.longitude, reloadKey])

  return { ...state, retry }
}
