import { selectionAsync } from 'expo-haptics';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/ui/back-button';
import { Icon } from '@/components/ui/icon';
import { bikeName, brandOf, BRANDS, searchBikes, type Bike } from '@/lib/bikes';
import { LIMITS } from '@/lib/rider';

type Props = { value: string; onPick: (bike: string) => void; onClose: () => void };

/** Full-screen list: pick a brand and then a model, or search everything at once. */
export function BikePicker({ value, onPick, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [brand, setBrand] = useState<string | undefined>(() => brandOf(value)?.name);
  const [query, setQuery] = useState('');

  const typed = query.trim();
  const models = BRANDS.find(({ name }) => name === brand)?.models ?? [];
  const bikes: Bike[] = typed ? searchBikes(typed, brand) : models.map((model) => ({ brand: brand!, model }));
  const typedBike = (brand && brandOf(typed)?.name !== brand ? `${brand} ${typed}` : typed).slice(0, LIMITS.bikeModel);

  const pick = (bike: string) => {
    selectionAsync().catch(() => {});
    onPick(bike);
  };
  const openBrand = (next: string | undefined) => {
    setQuery('');
    setBrand(next);
  };
  const back = () => (brand ? openBrand(undefined) : onClose());

  return (
    <Modal visible animationType="slide" onRequestClose={back} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: '#0D0F12' }}>
        <View className="w-full max-w-[480px] flex-1 self-center" style={{ paddingTop: insets.top + 16 }}>
          <View className="flex-row items-center gap-4 px-6">
            <BackButton onPress={back} />
            <Text accessibilityRole="header" className="flex-1 font-strong text-2xl text-crisp" numberOfLines={1}>
              {brand ?? 'Pick your bike'}
            </Text>
          </View>

          <View className="mx-6 mb-4 mt-5 h-14 flex-row items-center rounded-2xl bg-surface px-4">
            <Icon source={require('../../../assets/images/icons/search.svg')} size={22} color="#94A3B8" />
            <TextInput
              value={query}
              onChangeText={setQuery}
              accessibilityLabel="Search bikes"
              placeholder={brand ? `Search ${brand}` : 'Search any bike or scooter'}
              placeholderTextColor="#94A3B8"
              selectionColor="#FF5A1F"
              cursorColor="#FF5A1F"
              autoCorrect={false}
              maxLength={LIMITS.bikeModel}
              className="ml-3 h-full min-w-0 flex-1 p-0 font-body text-lg text-crisp outline-none"
            />
          </View>

          {!brand && !typed ? (
            <FlatList
              key="brands"
              data={BRANDS}
              keyExtractor={({ name }) => name}
              numColumns={2}
              columnWrapperStyle={{ gap: 12 }}
              contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 24, gap: 12 }}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openBrand(item.name)}
                  className="h-24 flex-1 justify-between rounded-2xl bg-surface p-4 active:opacity-70">
                  <Text className="font-strong text-base text-crisp" numberOfLines={1} adjustsFontSizeToFit>
                    {item.name}
                  </Text>
                  <Text className="font-body text-sm text-muted">{item.models.length === 1 ? '1 model' : `${item.models.length} models`}</Text>
                </Pressable>
              )}
            />
          ) : (
            <FlatList
              key={`models-${brand}`}
              data={bikes}
              keyExtractor={bikeName}
              contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 24 }}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const selected = bikeName(item) === value;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={bikeName(item)}
                    aria-selected={selected}
                    onPress={() => pick(bikeName(item))}
                    className="min-h-16 flex-row items-center border-b border-slate-800 py-3 active:opacity-70">
                    <View className="flex-1">
                      <Text className={`font-strong text-lg ${selected ? 'text-rev' : 'text-crisp'}`}>{item.model}</Text>
                      {!brand && <Text className="font-body text-sm text-muted">{item.brand}</Text>}
                    </View>
                    {selected && <Icon source={require('../../../assets/images/icons/check.svg')} color="#FF5A1F" />}
                  </Pressable>
                );
              }}
              ListFooterComponent={
                typed ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => pick(typedBike)}
                    className="mt-5 rounded-2xl border-2 border-slate-700 p-4 active:opacity-70">
                    <Text className="font-body text-sm text-muted">Not in the list? Use what you typed</Text>
                    <Text className="font-strong text-lg text-rev">{typedBike}</Text>
                  </Pressable>
                ) : (
                  <Text className="mt-5 font-body text-sm text-muted">Can’t find yours? Type it in the search box.</Text>
                )
              }
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
