import { Ionicons as Fallback } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps } from 'react';
import type { ImageStyle, StyleProp } from 'react-native';
import { useTheme } from '@/hooks/use-theme';

type IconProps = ComponentProps<typeof Fallback>;

const artwork: Partial<Record<IconProps['name'], number>> = {
  'home': require('@/assets/icons/mingcute--home-3-fill.svg'),
  'home-outline': require('@/assets/icons/home_24dp_1F1F1F_FILL0_wght400_GRAD0_opsz24.svg'),
  'search': require('@/assets/icons/tabler--search-filled.svg'),
  'search-outline': require('@/assets/icons/search_24dp_1F1F1F_FILL0_wght400_GRAD0_opsz24.svg'),
  'add': require('@/assets/icons/akar-icons--plus.svg'),
  'create': require('@/assets/icons/gridicons--create.svg'),
  'create-outline': require('@/assets/icons/gridicons--create.svg'),
  'chatbubble': require('@/assets/icons/mingcute--message-1-fill.svg'),
  'chatbubble-outline': require('@/assets/icons/akar-icons--comment.svg'),
  'chatbox': require('@/assets/icons/mingcute--message-1-fill.svg'),
  'chatbox-outline': require('@/assets/icons/mingcute--message-1-line.svg'),
  'chatbubbles': require('@/assets/icons/mingcute--message-1-fill.svg'),
  'chatbubbles-outline': require('@/assets/icons/mingcute--message-1-line.svg'),
  'notifications': require('@/assets/icons/mingcute--notification-fill.svg'),
  'notifications-outline': require('@/assets/icons/mingcute--notification-line.svg'),
  'bookmark': require('@/assets/icons/andrsrxn--bookmark-filled.svg'),
  'bookmark-outline': require('@/assets/icons/andrsrxn--bookmark.svg'),
  'heart': require('@/assets/icons/heart fill.svg'),
  'heart-outline': require('@/assets/icons/heart line.svg'),
  'thumbs-up': require('@/assets/icons/icon-park-solid--like.svg'),
  'thumbs-up-outline': require('@/assets/icons/icon-park-outline--like.svg'),
  'share-outline': require('@/assets/icons/codicon--share.svg'),
  'share-social-outline': require('@/assets/icons/codicon--share.svg'),
  'location': require('@/assets/icons/boxicons--location-filled.svg'),
  'location-outline': require('@/assets/icons/boxicons--location-filled.svg'),
  'options-outline': require('@/assets/icons/solar--tuning-2-linear.svg'),
  'filter-outline': require('@/assets/icons/solar--tuning-2-linear.svg'),
  'grid': require('@/assets/icons/board fill.svg'),
  'grid-outline': require('@/assets/icons/board icon.svg'),
  'albums': require('@/assets/icons/board fill.svg'),
  'albums-outline': require('@/assets/icons/board icon.svg'),
  'compass-outline': require('@/assets/icons/material-symbols-light--explore-outline-rounded.svg'),
  'arrow-up-outline': require('@/assets/icons/akar-icons--arrow-up-right.svg'),
  'snow-outline': require('@/assets/icons/curative icons/uix-solid--season-winter.svg'),
  'trail-sign-outline': require('@/assets/icons/curative icons/uix--travel-adventure-cover.svg'),
};

export const Ionicons = Object.assign(function Icon({ name, size = 24, color, style, accessibilityLabel }: IconProps) {
  const source = artwork[name];
  const theme = useTheme();
  const tint = color ?? theme.text;
  if (source == null || typeof tint !== 'string') return <Fallback name={name} size={size} color={tint} style={style} accessibilityLabel={accessibilityLabel} />;
  return (
    <Image
      key={`${name}:${tint}`}
      source={source}
      cachePolicy="memory"
      contentFit="contain"
      tintColor={tint}
      style={[style as StyleProp<ImageStyle>, { width: size, height: size }]}
      accessibilityLabel={accessibilityLabel}
      accessible={Boolean(accessibilityLabel)}
    />
  );
}, { glyphMap: Fallback.glyphMap });
