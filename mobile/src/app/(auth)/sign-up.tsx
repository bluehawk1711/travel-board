import { Redirect, type Href } from 'expo-router';

/** Registration now lives on the single auth screen in register mode. */
export default function SignUpRedirect() {
  return <Redirect href={'/(auth)/sign-in?mode=register' as Href} />;
}
