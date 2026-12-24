import Link from 'next/link'
import { ShieldX } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function UnauthorizedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <main className="card-base w-full max-w-md p-6 text-center sm:p-8">
        <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-md bg-emergency-50 text-emergency-600">
          <ShieldX className="h-5 w-5" aria-hidden />
        </div>
        <h1 className="text-lg font-semibold text-foreground">You don&apos;t have access to this page</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          This page is limited to a different role. If you think you should have access, ask an administrator.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Button asChild>
            <Link href="/">Go to home</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/login">Sign in with another account</Link>
          </Button>
        </div>
      </main>
    </div>
  )
}
