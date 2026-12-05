import Link from 'next/link';
import { GoogleSignIn } from '@/components/google-sign-in';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

export default function LoginPage() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md items-center">
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-2xl">Log in</CardTitle>
          <CardDescription>Same Firebase account as the Wingman mobile app.</CardDescription>
        </CardHeader>
        <CardContent>
          <GoogleSignIn intent="login" />
        </CardContent>
        <CardFooter className="text-sm text-muted-foreground">
          New here?{' '}
          <Link href="/signup" className="ml-1 text-foreground underline-offset-4 hover:underline">
            Create an account
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
