// LP single-note experiment. One reactor instance per input worker.
#include <cmath>
#include <signalsmith-pitchtrack/pitchtrack.h>

namespace {
constexpr int hop = 240;
signalsmith::pitchtrack::PitchTrack tracker;
float samples[hop];
float confidence;
}

extern "C" {
float* prepare() {
  tracker.configure(48000, hop);
  return samples;
}
void reset() { tracker.reset(); }
float tonality() { return confidence; }
float estimate() {
  tracker.analyse(samples, hop);
  auto &updates = tracker.updates();
  confidence = 0;
  if (updates.empty() || !updates.back().voiced) return 0;
  confidence = updates.back().tonality;
  return updates.back().hz;
}
}
