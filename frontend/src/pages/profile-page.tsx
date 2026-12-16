import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Mail, UserRound } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { getCurrentUser } from '../features/auth/auth.api'
import { useAuth } from '../features/auth/use-auth'
import { getApiErrorMessage } from '../lib/api'
import { useAuthStore } from '../store/auth.store'

export function ProfilePage() {
  const { user } = useAuth()
  const profile = useQuery({
    queryKey: ['current-user'],
    queryFn: getCurrentUser,
  })
  const setUser = useAuthStore((state) => state.setUser)

  useEffect(() => {
    if (profile.data) {
      setUser(profile.data)
    }
  }, [profile.data, setUser])

  const currentUser = profile.data ?? user

  return (
    <section className="mx-auto max-w-4xl">
      <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-400">
        Account
      </p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">Your profile</h1>
      <p className="mt-3 text-slate-400">View the details associated with your account.</p>

      {profile.isError && (
        <p className="mt-8 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
          {getApiErrorMessage(profile.error, 'Unable to load your profile.')}
        </p>
      )}

      {profile.isLoading && !currentUser ? (
        <div className="mt-8 h-48 animate-pulse rounded-2xl bg-slate-900/60" />
      ) : currentUser ? (
        <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/50 p-6 sm:p-8">
          <div className="flex items-center gap-4 border-b border-slate-800 pb-6">
            <span className="rounded-2xl bg-cyan-400/10 p-4 text-cyan-300">
              <UserRound size={28} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-semibold">{currentUser.name}</h2>
              <p className="mt-1 truncate text-sm text-slate-400">{currentUser.email}</p>
            </div>
          </div>

          <dl className="mt-6 grid gap-5 sm:grid-cols-2">
            <ProfileDetail
              icon={<UserRound size={17} />}
              label="Name"
              value={currentUser.name}
            />
            <ProfileDetail
              icon={<Mail size={17} />}
              label="Email"
              value={currentUser.email}
            />
            <ProfileDetail
              icon={<CalendarDays size={17} />}
              label="Member since"
              value={formatDate(currentUser.createdAt)}
            />
            <ProfileDetail
              icon={<UserRound size={17} />}
              label="Account ID"
              value={String(currentUser.id)}
            />
          </dl>
        </div>
      ) : profile.isError ? null : (
        <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-sm text-slate-400">
          Profile information is not available.
        </div>
      )}
    </section>
  )
}

function ProfileDetail({
  icon,
  label,
  value,
}: {
  icon: ReactNode
  label: string
  value: string
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 text-slate-500">{icon}</span>
      <div>
        <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
        <dd className="mt-1 break-words text-sm text-slate-200">{value}</dd>
      </div>
    </div>
  )
}

function formatDate(value?: string): string {
  if (!value) return 'Not available'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(date)
}
