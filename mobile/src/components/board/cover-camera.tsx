import { Modal, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Camera } from '@/components/panelui/camera';
import { IconButton } from '@/components/ui/icon-button';
import { ThemedText } from '@/components/themed-text';
import type { EditableImage } from '@/lib/image-edit';

export function CoverCamera({ onClose, onCapture }: {
  onClose: () => void;
  onCapture: (photo: EditableImage) => void;
}) {
  return <Modal animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
    <GestureHandlerRootView style={styles.camera}>
    <Camera mode="photo" style={styles.camera} onCapture={(capture) => {
      if (capture.type === 'photo') onCapture(capture);
    }}>
      <Camera.Preview permissionDescription="Allow camera access to take a board cover photo." />
      <Camera.Header>
        <View style={styles.header}>
          <IconButton icon="close" label="Close camera" onPress={onClose} backgroundColor="#222222BB" color="#FFF" />
          <ThemedText type="smallBold" style={styles.title}>Board cover</ThemedText>
          <Camera.Flip />
        </View>
      </Camera.Header>
      <Camera.Footer>
        <Camera.Controls>
          <Camera.Flash />
          <Camera.Shutter />
          <Camera.Timer />
        </Camera.Controls>
      </Camera.Footer>
    </Camera>
    </GestureHandlerRootView>
  </Modal>;
}

const styles = StyleSheet.create({
  camera: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#FFF' },
});
