import { Redirect } from 'expo-router';

/** Only holds the place of the + button in the tab bar, which opens this screen itself. */
export default function NewRide() {
  return <Redirect href="/create-ride" />;
}
