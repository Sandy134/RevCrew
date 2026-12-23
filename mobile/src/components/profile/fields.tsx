import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { OptionCard } from '@/components/ui/option-card';
import { Problem } from '@/components/ui/problem';
import { TextField } from '@/components/ui/text-field';
import { formatKm, GENDERS, LIMITS, onlyDigits, RIDER_TYPES, type Draft, type Problems } from '@/lib/rider';

import { BikePicker } from './bike-picker';
import { PhotoField } from './photo-field';

/** The profile inputs, shared by first-time setup and the edit screen. */
export type FieldProps = {
  draft: Draft;
  /** Only the problems that should be visible right now. */
  problems: Problems;
  onChange: (change: Partial<Draft>) => void;
};

export function NameFields({ draft, problems, onChange }: FieldProps) {
  return (
    <View className="gap-6">
      <PhotoField draft={draft} onChange={onChange} />
      <TextField
        label="Full name"
        value={draft.fullName}
        onChangeText={(fullName) => onChange({ fullName })}
        problem={problems.fullName}
        maxLength={LIMITS.fullName}
        autoCapitalize="words"
        autoComplete="name"
        placeholder="Your name"
      />
      <TextField
        label="Nickname"
        value={draft.nickname}
        onChangeText={(nickname) => onChange({ nickname })}
        problem={problems.nickname}
        hint="Your road name. It’s what the crew sees in chats"
        maxLength={LIMITS.nickname}
        autoCapitalize="words"
        autoCorrect={false}
        placeholder="Ghost, Maverick, Bullet…"
      />
    </View>
  );
}

export function BikeField({ draft, problems, onChange }: FieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Text className="mb-2 font-strong text-base text-slate-300">Bike</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={draft.bikeModel ? `Bike, ${draft.bikeModel}. Change` : 'Pick your bike'}
        onPress={() => setOpen(true)}
        className={`min-h-16 flex-row items-center rounded-2xl border-2 bg-surface px-5 py-3 active:opacity-70 ${problems.bikeModel ? 'border-orange-300' : 'border-slate-700'}`}>
        <Text className={`flex-1 font-body text-lg ${draft.bikeModel ? 'text-crisp' : 'text-slate-400'}`}>{draft.bikeModel || 'Pick brand and model'}</Text>
        <Icon source={require('../../../assets/images/icons/forward.svg')} color="#94A3B8" />
      </Pressable>
      {problems.bikeModel ? (
        <Problem text={problems.bikeModel} />
      ) : (
        <Text className="mt-2 font-body text-sm text-muted">More than one? Go with the one you ride most</Text>
      )}
      {open && (
        <BikePicker
          value={draft.bikeModel}
          onClose={() => setOpen(false)}
          onPick={(bikeModel) => {
            onChange({ bikeModel });
            setOpen(false);
          }}
        />
      )}
    </View>
  );
}

export function RiderTypeField({ draft, problems, onChange }: FieldProps) {
  return (
    <View accessibilityRole="radiogroup" className="gap-3">
      {RIDER_TYPES.map(({ value, ...type }) => (
        <OptionCard key={value} {...type} selected={draft.riderType === value} onPress={() => onChange({ riderType: value })} />
      ))}
      <Problem text={problems.riderType} />
    </View>
  );
}

const KM_PRESETS = [1_000, 5_000, 10_000, 25_000, 50_000, 100_000];

export function ExperienceField({ draft, problems, onChange, big }: FieldProps & { big?: boolean }) {
  return (
    <View className="gap-4">
      <TextField
        label="Distance ridden so far"
        value={draft.experienceKm}
        onChangeText={(text) => onChange({ experienceKm: onlyDigits(text) })}
        problem={problems.experienceKm}
        hint="A rough guess is fine"
        unit="km"
        big={big}
        keyboardType="number-pad"
        maxLength={7}
        placeholder="0"
      />
      <View className="flex-row flex-wrap gap-2">
        {KM_PRESETS.map((km) => (
          <Chip
            key={km}
            role="button"
            label={formatKm(km)}
            selected={draft.experienceKm === String(km)}
            onPress={() => onChange({ experienceKm: String(km) })}
          />
        ))}
      </View>
    </View>
  );
}

export function AboutFields({ draft, problems, onChange }: FieldProps) {
  return (
    <View className="gap-6">
      <TextField
        label="Age"
        value={draft.age}
        onChangeText={(text) => onChange({ age: onlyDigits(text) })}
        problem={problems.age}
        unit="years"
        keyboardType="number-pad"
        maxLength={3}
        placeholder="18+"
      />
      <View>
        <Text className="mb-2 font-strong text-base text-slate-300">Gender</Text>
        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
          {GENDERS.map(({ value, label }) => (
            <Chip key={value} label={label} selected={draft.gender === value} onPress={() => onChange({ gender: value })} />
          ))}
        </View>
        <Problem text={problems.gender} />
      </View>
    </View>
  );
}
