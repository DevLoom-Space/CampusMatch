import React from "react";
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type ModalProps,
} from "react-native";

type ImageSource = ImageSourcePropType | { uri: string };

type ImageViewerSlotProps = {
  imageIndex: number;
};

type ChatImageViewerProps = {
  images: ImageSource[];
  keyExtractor?: (imageSrc: ImageSource, index: number) => string;
  imageIndex: number;
  visible: boolean;
  onRequestClose: () => void;
  onLongPress?: (image: ImageSource) => void;
  onImageIndexChange?: (imageIndex: number) => void;
  presentationStyle?: ModalProps["presentationStyle"];
  animationType?: ModalProps["animationType"];
  backgroundColor?: string;
  swipeToCloseEnabled?: boolean;
  doubleTapToZoomEnabled?: boolean;
  delayLongPress?: number;
  HeaderComponent?: React.ComponentType<ImageViewerSlotProps>;
  FooterComponent?: React.ComponentType<ImageViewerSlotProps>;
};

export default function ChatImageViewer({
  images,
  imageIndex,
  visible,
  onRequestClose,
  presentationStyle,
  animationType = "fade",
  backgroundColor = "#000000",
  HeaderComponent,
  FooterComponent,
}: ChatImageViewerProps) {
  const activeImage = images[imageIndex] || images[0] || null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType={animationType}
      presentationStyle={presentationStyle}
      onRequestClose={onRequestClose}
    >
      <View style={[styles.root, { backgroundColor }]}>
        {HeaderComponent ? (
          <View style={styles.header}>
            <HeaderComponent imageIndex={imageIndex} />
          </View>
        ) : null}

        <Pressable style={styles.dismissLayer} onPress={onRequestClose}>
          {activeImage ? (
            <Image
              source={activeImage}
              style={styles.image}
              resizeMode="contain"
            />
          ) : null}
        </Pressable>

        {FooterComponent ? (
          <View style={styles.footer}>
            <FooterComponent imageIndex={imageIndex} />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  dismissLayer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
});
