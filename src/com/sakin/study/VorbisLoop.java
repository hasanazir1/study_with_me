package com.sakin.study;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.os.SystemClock;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import java.util.function.BooleanSupplier;

/** Decode one local loop off the UI thread. The mixer owns timing after loading. */
final class VorbisLoop {
    private static final int CHANNELS = 2;
    private static final int SAMPLES = PcmMixer.RATE * 60 * CHANNELS;

    static short[] read(AssetManager assets, String file, BooleanSupplier cancelled) throws IOException {
        MediaExtractor extractor = new MediaExtractor();
        try (AssetFileDescriptor asset = assets.openFd("audio/" + file)) {
            extractor.setDataSource(asset.getFileDescriptor(), asset.getStartOffset(), asset.getLength());
            MediaFormat format = extractor.getTrackFormat(0);
            if (!"audio/vorbis".equals(format.getString(MediaFormat.KEY_MIME))) {
                throw new IOException("Expected Vorbis audio");
            }
            checkPcmLayout(format);
            extractor.selectTrack(0);
            MediaCodec decoder = MediaCodec.createDecoderByType("audio/vorbis");
            try {
                decoder.configure(format, null, null, 0);
                decoder.start();
                return decode(extractor, decoder, cancelled);
            } finally {
                decoder.release();
            }
        } finally {
            extractor.release();
        }
    }

    private static void checkPcmLayout(MediaFormat format) throws IOException {
        if (format.getInteger(MediaFormat.KEY_SAMPLE_RATE) != PcmMixer.RATE
                || format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) != CHANNELS
                || (format.containsKey(MediaFormat.KEY_PCM_ENCODING)
                    && format.getInteger(MediaFormat.KEY_PCM_ENCODING) != AudioFormat.ENCODING_PCM_16BIT)) {
            throw new IOException("Unsupported loop format");
        }
    }

    private static short[] decode(MediaExtractor source, MediaCodec decoder, BooleanSupplier cancelled) throws IOException {
        short[] samples = new short[SAMPLES];
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        int count = 0;
        boolean inputDone = false;
        long lastProgress = SystemClock.elapsedRealtime();
        while (!cancelled.getAsBoolean()) {
            if (!inputDone) {
                int input = decoder.dequeueInputBuffer(1000);
                if (input >= 0) {
                    int size = source.readSampleData(decoder.getInputBuffer(input), 0);
                    inputDone = size < 0;
                    decoder.queueInputBuffer(input, 0, Math.max(0, size), inputDone ? 0 : source.getSampleTime(),
                            inputDone ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0);
                    if (!inputDone) source.advance();
                    lastProgress = SystemClock.elapsedRealtime();
                }
            }
            int output = decoder.dequeueOutputBuffer(info, inputDone ? 10000 : 0);
            if (output == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                checkPcmLayout(decoder.getOutputFormat());
            } else if (output >= 0) {
                if (info.size > 0 && (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                    ByteBuffer buffer = decoder.getOutputBuffer(output);
                    if (buffer == null || info.size % 4 != 0) throw new IOException("Invalid PCM block");
                    buffer.position(info.offset);
                    buffer.limit(info.offset + info.size);
                    int available = info.size / 2;
                    int copy = Math.min(available, Math.max(0, SAMPLES - count));
                    if (copy > 0) buffer.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(samples, count, copy);
                    count += available;
                    if (count > SAMPLES + 8192) throw new IOException("Loop exceeds expected duration");
                }
                decoder.releaseOutputBuffer(output, false);
                lastProgress = SystemClock.elapsedRealtime();
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                    if (count < SAMPLES - 2048) throw new IOException("Incomplete loop");
                    return count < SAMPLES ? Arrays.copyOf(samples, count) : samples;
                }
            }
            if (SystemClock.elapsedRealtime() - lastProgress > 5000) throw new IOException("Audio decoder stalled");
        }
        throw new IOException("Sound selection changed");
    }
}
