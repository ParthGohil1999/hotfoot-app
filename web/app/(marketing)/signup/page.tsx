import Link from 'next/link';
import { GoogleSignIn } from '@/components/google-sign-in';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';

export default function SignupPage() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md items-center">
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-2xl">Create an account</CardTitle>
          <CardDescription>Save workflows in the cloud and sync them to your phone.</CardDescription>
        </CardHeader>
        <CardContent>
          <GoogleSignIn intent="signup" />
        </CardContent>
        <CardFooter className="text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link href="/login" className="ml-1 text-foreground underline-offset-4 hover:underline">
            Log in
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
