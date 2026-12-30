// The worker only reads compressed packet metadata. It never decodes video frames.
import { Input, BlobSource, ALL_FORMATS, EncodedPacketSink } from 'mediabunny';
import { presentationTimes } from './timing.js';
self.onmessage = async ({ data: { file, duration } }) => {
  let input;
  try {
    input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('No video');
    const times = [];
    const sink = new EncodedPacketSink(track);
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
      times.push(packet.timestamp);
      if (times.length > 1500000) throw new Error('Index size limit');
    }
    const pts = presentationTimes(times, duration);
    if (!pts) throw new Error('No usable presentation times');
    const result = new Float64Array(pts);
    self.postMessage(result, [result.buffer]);
  } catch {
    self.postMessage(null);
  } finally {
    input?.dispose();
  }
};
