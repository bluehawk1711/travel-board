import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Skeleton, SkeletonGroup } from '@/components/panelui/skeleton';
import { Spacing } from '@/constants/theme';

const labels = {
  places: 'Loading places', destinations: 'Loading destinations', place: 'Loading place details',
  board: 'Loading board', boards: 'Loading boards', members: 'Loading collaborators',
  following: 'Loading feed', map: 'Loading map', drive: 'Loading route', profile: 'Loading profile',
  chat: 'Loading messages', chats: 'Loading conversations', notifications: 'Loading notifications',
  weather: 'Loading forecast', reviews: 'Loading reviews', session: 'Restoring your session',
  form: 'Loading board details',
  comments: 'Loading comments',
  reactions: 'Loading reactions',
  feed: 'Loading inspiration',
  experience: 'Loading experiences',
  picker: 'Loading place picker',
};

export function LoadingSection({ for: target, style, compact = false, grid = false }: {
  for: keyof typeof labels; style?: StyleProp<ViewStyle>; compact?: boolean; grid?: boolean;
}) {
  let placeholders;
  if (compact) {
    placeholders = <Rows count={1} avatar />;
  } else if (target === 'chat') {
    placeholders = ['57%', '43%', '66%', '47%'].map((width, index) => (
      <Skeleton key={width} style={[styles.bubble, { width: width as `${number}%`, alignSelf: index % 2 ? 'flex-end' : 'flex-start' }]} />
    ));
  } else if (grid || target === 'boards' || target === 'following' || target === 'destinations') {
    placeholders = <View style={styles.grid}>
      {[0, 1, 2, 3].map((index) => <Skeleton key={index} style={styles.tile} />)}
    </View>;
  } else if (target === 'experience') {
    placeholders = (
      <>
        <View style={[styles.expCard, { borderColor: 'transparent' }]}>
          <Skeleton style={styles.expPhoto} />
          <View style={styles.expBody}>
            <View style={styles.expAuthorRow}>
              <Skeleton style={styles.expAvatar} />
              <View style={styles.lines}><Skeleton style={[styles.line, styles.short]} /><Skeleton style={[styles.line, { width: '34%' }]} /></View>
            </View>
            <Skeleton style={styles.line} />
            <Skeleton style={[styles.line, { width: '72%' }]} />
            <Skeleton style={styles.expPlace} />
          </View>
        </View>
      </>
    );
  } else if (target === 'feed') {
    placeholders = <><Skeleton style={styles.hero} /><Skeleton style={styles.hero} /></>;
  } else if (target === 'profile' || target === 'place' || target === 'map') {
    placeholders = <>
      <Skeleton style={styles.hero} />
      {target === 'profile' ? <Skeleton style={styles.portrait} /> : null}
      <Skeleton style={styles.heading} />
      <Lines />
    </>;
  } else if (target === 'board' || target === 'form') {
    placeholders = <>
      <Skeleton style={styles.heading} />
      <Skeleton style={styles.toolbar} />
      {target === 'board' ? <Skeleton style={styles.canvas} /> : null}
      <Rows count={3} avatar={target === 'board'} />
    </>;
  } else if (target === 'drive' || target === 'weather' || target === 'reviews' || target === 'session') {
    placeholders = <Rows count={1} avatar />;
  } else {
    placeholders = <Rows count={3} avatar />;
  }
  return (
    <SkeletonGroup
      accessibilityRole="progressbar"
      accessibilityLabel={labels[target]}
      accessibilityState={{ busy: true }}
      style={[styles.section, style]}
    >
      {placeholders}
    </SkeletonGroup>
  );
}

function Lines() {
  return <View style={styles.lines}>
    <Skeleton style={styles.line} />
    <Skeleton style={[styles.line, styles.short]} />
  </View>;
}

function Rows({ count, avatar }: { count: number; avatar: boolean }) {
  return Array.from({ length: count }, (_, index) => (
    <View key={index} style={styles.row}>
      {avatar ? <Skeleton style={styles.thumb} /> : null}
      <Lines />
    </View>
  ));
}

const styles = StyleSheet.create({
  section: { width: '100%', alignSelf: 'stretch', gap: Spacing.three, paddingVertical: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  tile: { width: '48%', height: 124, borderRadius: 16 },
  hero: { height: 152, borderRadius: 20 },
  portrait: { width: 72, height: 72, borderRadius: 36, marginTop: -40, marginLeft: 10 },
  heading: { width: '54%', height: 25 },
  toolbar: { height: 44, borderRadius: 12 },
  canvas: { height: 190, borderRadius: 20 },
  bubble: { height: 48, borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 50 },
  thumb: { width: 50, height: 50, borderRadius: 12 },
  lines: { flex: 1, gap: Spacing.two, alignSelf: 'stretch', justifyContent: 'center' },
  line: { width: '78%', height: 12 },
  short: { width: '55%', height: 9 },
  expCard: { borderRadius: 20, overflow: 'hidden', gap: 0 },
  expPhoto: { width: '100%', height: 220, borderRadius: 0 },
  expBody: { padding: Spacing.three, gap: Spacing.two },
  expAuthorRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  expAvatar: { width: 34, height: 34, borderRadius: 17 },
  expPlace: { height: 54, borderRadius: 16 },
});
