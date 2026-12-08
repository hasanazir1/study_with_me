"""Offline asset integrity and mix headroom checks, using FFmpeg for independent decoding."""
from pathlib import Path
import array,hashlib,json,subprocess,sys
root=Path(__file__).resolve().parents[1]
catalog=json.loads((root/'assets/scenes.json').read_text(encoding='utf-8'))
report=json.loads((root/'tools/audio-analysis.json').read_text(encoding='utf-8'))
peaks={};hashes=set()
for name,expected in report.items():
    path=root/'assets/audio'/f'{name}.ogg'
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    assert digest==expected['sha256'],f'{name}: asset changed without regenerating analysis'
    assert digest not in hashes,'Duplicated audio';hashes.add(digest)
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(path)]))['streams']
    assert len(info)==1 and info[0]['codec_name']=='vorbis' and info[0]['channels']==2,name
    assert int(info[0]['sample_rate'])==32000 and int(info[0]['duration_ts'])==1920000,name
    raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-f','s16le','pipe:1'])
    pcm=array.array('h',raw)
    assert len(pcm)==1920000*2,name
    if sys.byteorder!='little':pcm.byteswap()
    peak=max(abs(x)for x in pcm)/32768;peaks[path.name]=peak
    assert peak<.90,f'{name}: insufficient headroom'
    assert any(pcm[i]!=pcm[i+1] for i in range(0,len(pcm),320)),f'{name}: duplicated mono'
    # A periodic recording boundary should look like an ordinary adjacent sample.
    ordinary=sorted(abs(pcm[i]-pcm[i-2])for i in range(2,len(pcm),320))
    limit=ordinary[int(len(ordinary)*.999)]+16
    assert max(abs(pcm[0]-pcm[-2]),abs(pcm[1]-pcm[-1]))<=limit,f'{name}: discontinuity at wrap'
    assert min(sum(x*x for x in pcm[i:i+64000:16])/4000 for i in range(0,len(pcm),64000))>1000,f'{name}: silence in loop'
for preset in catalog:
    if not preset['layers']:continue
    assert sum(peaks[layer['file']]*layer['gain'] for layer in preset['layers'])*.86<.99, f"{preset['id']}: mix can clip with sliders at 100%"
assert len(hashes)==7
print('PASS: seven distinct 60s stereo loops, source hashes, headroom, non-mono channels, continuous boundaries and maximum-level mix safety')
