import {
  Accuracy,
  getCurrentPositionAsync,
  getForegroundPermissionsAsync,
  getLastKnownPositionAsync,
  requestForegroundPermissionsAsync,
} from 'expo-location';
import { selectionAsync } from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, SlideInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MapCredit } from '@/components/map/credit';
import { MapView } from '@/components/map/map-view';
import type { MapViewRef } from '@/components/map/shared';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { INDIA, kmBetween, phoneSearchIsOff, placeAt, searchPlaces, type Place, type Point } from '@/lib/places';

const CLOSE_ZOOM = 14;
const PIN_SIZE = 52;

type Props = { title: string; value: Place | null; near: Point | null; inRide: Place[]; onPick: (place: Place) => void; onClose: () => void };

/** Full-screen map with a pin fixed in the middle: search, or slide the map under the pin. */
export function PlacePicker({ title, value, near, inRide, onPick, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const map = useRef<MapViewRef>(null);
  const opening = value ?? near;

  // Where the pin is, and what we call that spot. `place` is null while the name is being looked up.
  const [point, setPoint] = useState<Point | null>(value);
  const [place, setPlace] = useState<Place | null>(value);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // A place picked from the search keeps its own name when the map lands on it.
  const landing = useRef<Place | null>(null);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);

  const lift = useSharedValue(0);
  const pinStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -14 * lift.get() }] }));
  const shadowStyle = useAnimatedStyle(() => ({ opacity: 0.6 - 0.3 * lift.get(), transform: [{ scale: 1 + 0.5 * lift.get() }] }));

  // Open on the rider's own area if they already allowed location. Never asks here.
  useEffect(() => {
    if (opening) return;
    let gone = false;
    getForegroundPermissionsAsync()
      .then(({ granted }) => (granted ? getLastKnownPositionAsync() : null))
      .then((last) => {
        if (last && !gone && !landing.current) map.current?.flyTo({ lat: last.coords.latitude, lng: last.coords.longitude }, 11);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [opening]);

  useEffect(() => {
    if (!point || place) return;
    const controller = new AbortController();
    const wait = setTimeout(() => {
      placeAt(point, controller.signal).then((found) => {
        if (!controller.signal.aborted) setPlace(found);
      });
    }, 500);
    return () => {
      clearTimeout(wait);
      controller.abort();
    };
  }, [point, place]);

  const grab = () => {
    landing.current = null;
    setNotice(null);
    Keyboard.dismiss();
  };

  const settle = (center: Point) => {
    lift.set(withSpring(0, { damping: 12 }));
    const target = landing.current;
    if (target && samePoint(target, center)) {
      setPoint(target);
      setPlace(target);
      return;
    }
    // The map also reports settling when it first opens, or when only its size changed.
    if (samePoint(point ?? opening ?? INDIA, center)) return;
    setPoint(center);
    setPlace(null);
  };

  const choose = (found: Place) => {
    selectionAsync().catch(() => {});
    Keyboard.dismiss();
    setSearching(false);
    setQuery('');
    setNotice(found.unsure ? 'This is the closest match. Check that the pin is on the right spot.' : null);
    landing.current = found;
    setPoint(found);
    setPlace(found);
    map.current?.flyTo(found, CLOSE_ZOOM);
  };

  const goToMe = async () => {
    setNotice(null);
    setLocating(true);
    try {
      const { granted } = await requestForegroundPermissionsAsync();
      if (!granted) {
        setNotice('Location is off for RevCrew. Search or move the map instead.');
        return;
      }
      const { coords } = await getCurrentPositionAsync({ accuracy: Accuracy.Balanced });
      landing.current = null;
      map.current?.flyTo({ lat: coords.latitude, lng: coords.longitude }, 15);
    } catch (error) {
      console.warn('Could not get the location:', error);
      setNotice('Couldn’t find you. Check that location is turned on.');
    } finally {
      setLocating(false);
    }
  };

  return (
    <Animated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, { backgroundColor: '#0D0F12' }]} accessibilityViewIsModal>
      <MapView ref={map} center={opening ?? INDIA} zoom={value ? CLOSE_ZOOM : near ? 10 : 3.6} onGrab={grab} onMove={() => lift.set(withSpring(1))} onSettle={settle} />

      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }]}>
        <Animated.View style={[{ position: 'absolute', width: 12, height: 6, borderRadius: 6, backgroundColor: '#000' }, shadowStyle]} />
        {/* The tip of the pin, not its middle, marks the spot. */}
        <Animated.View style={[{ marginBottom: PIN_SIZE * 0.9 }, pinStyle]}>
          <Icon source={require('../../../assets/images/icons/pin.svg')} size={PIN_SIZE} color="#FF5A1F" />
        </Animated.View>
      </View>

      {!searching && (
        <View className="absolute bottom-0 left-0 right-0" style={{ pointerEvents: 'box-none' }}>
          <View className="flex-row items-end justify-between px-4 pb-3" style={{ pointerEvents: 'box-none' }}>
            <MapCredit />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go to my location"
              disabled={locating}
              onPress={goToMe}
              className="h-14 w-14 items-center justify-center rounded-full border border-slate-700 bg-surface active:opacity-70">
              {locating ? <ActivityIndicator color="#FF5A1F" /> : <Icon source={require('../../../assets/images/icons/locate.svg')} color="#FF5A1F" />}
            </Pressable>
          </View>
          <Animated.View entering={SlideInDown.duration(320)}>
            <View
              className="w-full max-w-[480px] self-center rounded-t-[32px] border-t border-slate-700 bg-surface px-6 pt-6"
              style={{ paddingBottom: insets.bottom + 16 }}>
              <View className="mb-5 min-h-14 justify-center" accessibilityLiveRegion="polite">
                {place ? (
                  <>
                    <Text className="font-strong text-xl text-crisp" numberOfLines={1}>
                      {place.name}
                    </Text>
                    {place.area !== '' && (
                      <Text className="font-body text-base text-slate-300" numberOfLines={1}>
                        {place.area}
                      </Text>
                    )}
                  </>
                ) : (
                  <Text className="font-body text-base text-slate-300">{point ? 'Finding the name of this spot…' : 'Search, or slide the map under the pin'}</Text>
                )}
                {notice && <Text className="mt-1 font-body text-sm text-orange-300">{notice}</Text>}
              </View>
              <Button label={title} disabled={!place} onPress={() => place && onPick(place)} />
            </View>
          </Animated.View>
        </View>
      )}

      {searching && <SearchResults query={query.trim()} near={point ?? near} inRide={inRide} top={insets.top + 88} onPick={choose} />}

      <View className="absolute left-0 right-0 w-full max-w-[480px] flex-row items-center gap-3 self-center px-4" style={{ top: insets.top + 16 }}>
        <BackButton
          onPress={() => {
            Keyboard.dismiss();
            if (searching) setSearching(false);
            else onClose();
          }}
        />
        <View className="h-14 flex-1 flex-row items-center rounded-2xl border border-slate-700 bg-surface px-4">
          <Icon source={require('../../../assets/images/icons/search.svg')} size={22} color="#94A3B8" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setSearching(true)}
            accessibilityLabel="Search for a place"
            placeholder="Search town, café, viewpoint…"
            placeholderTextColor="#94A3B8"
            selectionColor="#FF5A1F"
            cursorColor="#FF5A1F"
            autoCorrect={false}
            returnKeyType="search"
            maxLength={100}
            className="ml-3 h-full min-w-0 flex-1 p-0 font-body text-lg text-crisp outline-none"
          />
          {query !== '' && (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12} onPress={() => setQuery('')}>
              <Icon source={require('../../../assets/images/icons/close.svg')} size={20} color="#94A3B8" />
            </Pressable>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

type Answer = { query: string; places: Place[]; state: 'searching' | 'done' | 'failed' };

type SearchProps = { query: string; near: Point | null; inRide: Place[]; top: number; onPick: (place: Place) => void };

function SearchResults({ query, near, inRide, top, onPick }: SearchProps) {
  // The last answer stays on screen while the next one loads. Places are added as each source answers.
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [phoneOff, setPhoneOff] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ready = query.length >= 3;

  useEffect(() => {
    phoneSearchIsOff().then(setPhoneOff, () => {});
  }, []);

  const allowPhoneSearch = async () => {
    const { granted } = await requestForegroundPermissionsAsync().catch(() => ({ granted: false }));
    setPhoneOff(false); // asked once; don't nag
    if (granted) setAttempt((n) => n + 1);
  };

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const wait = setTimeout(() => {
      let places: Place[] = [];
      const show = (state: Answer['state']) => {
        if (!controller.signal.aborted) setAnswer({ query, places, state });
      };
      searchPlaces(query, near, controller.signal, (found) => {
        places = found;
        if (found.length > 0) show('searching');
      }).then(
        () => show('done'),
        (error) => {
          if (!controller.signal.aborted) console.warn('Place search failed:', error);
          show('failed');
        },
      );
    }, 400);
    return () => {
      clearTimeout(wait);
      controller.abort();
    };
  }, [query, near, ready, attempt]);

  // Places already in the ride come first, so ending where you started gives exactly the same spot.
  const again = ready ? inRide.filter(({ name }) => name.toLowerCase().startsWith(query.toLowerCase())) : [];
  const found = (ready && answer?.places) || [];
  const places = [...again, ...found.filter((place) => !again.some((known) => known.name === place.name && kmBetween(known, place) < 5))];
  const message = !ready
    ? 'Type at least 3 letters'
    : answer?.query !== query
      ? 'Searching…'
      : answer.state === 'failed'
        ? 'Couldn’t search. Check your connection, or slide the map instead.'
        : 'Nothing found. Try the nearest town, then slide the map to the exact spot.';

  return (
    <KeyboardAvoidingView behavior="padding" style={[StyleSheet.absoluteFill, { backgroundColor: '#0D0F12', paddingTop: top }]}>
      <FlatList
        data={places}
        keyExtractor={({ lat, lng, name }) => `${name}${lat}${lng}`}
        keyboardShouldPersistTaps="handled"
        className="w-full max-w-[480px] self-center"
        contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 24 }}
        ListEmptyComponent={
          <View className="mt-6 gap-5">
            <Text accessibilityLiveRegion="polite" className="text-center font-body text-base text-slate-300">
              {message}
            </Text>
            {phoneOff && ready && answer?.query === query && (
              <>
                <Text className="text-center font-body text-base text-slate-300">Your phone can find many more places if you allow location.</Text>
                <Button label="Allow location" kind="quiet" onPress={allowPhoneSearch} />
              </>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => onPick(item)}
            className="min-h-16 flex-row items-center border-b border-slate-800 py-3 active:opacity-70">
            <Icon source={require('../../../assets/images/icons/pin.svg')} size={22} color="#FF5A1F" />
            <View className="ml-4 flex-1">
              <Text className="font-strong text-lg text-crisp" numberOfLines={1}>
                {item.name}
              </Text>
              {item.area !== '' && (
                <Text className="font-body text-sm text-slate-300" numberOfLines={1}>
                  {item.area}
                </Text>
              )}
              {item.unsure && <Text className="font-body text-sm text-orange-300">Closest match. Check the pin on the map.</Text>}
            </View>
          </Pressable>
        )}
      />
    </KeyboardAvoidingView>
  );
}

const samePoint = (a: Point, b: Point) => Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lng - b.lng) < 1e-4;
