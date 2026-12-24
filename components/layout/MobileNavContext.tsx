'use client'

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { UserRole } from '@/lib/types/database'

interface MobileNavContextType {
  isOpen: boolean
  open: () => void
  close: () => void
  toggle: () => void
}

const MobileNavContext = createContext<MobileNavContextType>({
  isOpen: false,
  open: () => {},
  close: () => {},
  toggle: () => {},
})

export interface ShellUser {
  role: UserRole
  fullName: string
  email: string
  /** Unread rows in the user's own notifications inbox. null = this role has no inbox. */
  unreadNotifications: number | null
}

interface ShellContextType {
  user: ShellUser | null
  commandOpen: boolean
  setCommandOpen: (open: boolean) => void
}

const ShellContext = createContext<ShellContextType>({
  user: null,
  commandOpen: false,
  setCommandOpen: () => {},
})

export function MobileNavProvider({
  children,
  user = null,
}: {
  children: React.ReactNode
  user?: ShellUser | null
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)

  const open = useCallback(() => setIsOpen(true), [])
  const close = useCallback(() => setIsOpen(false), [])
  const toggle = useCallback(() => setIsOpen((prev) => !prev), [])

  const nav = useMemo(() => ({ isOpen, open, close, toggle }), [isOpen, open, close, toggle])
  const shell = useMemo(() => ({ user, commandOpen, setCommandOpen }), [user, commandOpen])

  return (
    <ShellContext.Provider value={shell}>
      <MobileNavContext.Provider value={nav}>{children}</MobileNavContext.Provider>
    </ShellContext.Provider>
  )
}

export function useMobileNav() {
  return useContext(MobileNavContext)
}

export function useShell() {
  return useContext(ShellContext)
}
