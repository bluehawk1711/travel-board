import type { ComponentProps } from 'react';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { ScrollableSearch, useScrollableSearch } from '@/components/reacticx/scrollable-search';
import { SearchField } from '@/components/ui/search-field';

function AnimatedField(props: ComponentProps<typeof SearchField>) {
  const { isFocused, setIsFocused } = useScrollableSearch();
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(isFocused ? 1 : 0.985, { damping: 22, stiffness: 230 }) }],
  }));

  return (
    <Animated.View style={animated}>
      <SearchField {...props} onFocus={(event) => { setIsFocused(true); props.onFocus?.(event); }} onBlur={(event) => { setIsFocused(false); props.onBlur?.(event); }} />
    </Animated.View>
  );
}

export function DiscoverySearchField(props: ComponentProps<typeof SearchField>) {
  return <ScrollableSearch fitContent><AnimatedField {...props} /></ScrollableSearch>;
}
