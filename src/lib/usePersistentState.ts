import { useEffect, useState } from 'react'

/** useState that survives page reloads (localStorage). Results stay visible after refresh. */
export function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key)
      return raw === null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      if (value === null || value === undefined || value === '') window.localStorage.removeItem(key)
      else window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Storage full or disabled: the app still works, it just won't remember.
    }
  }, [key, value])
  return [value, setValue] as const
}
