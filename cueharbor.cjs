#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const {parseArgs} = require('node:util');
const {readCaptions, selectRole, toSrt, planRehearsal, retime, cutsCsv, MAX_BYTES} = require('./cueharbor.js');
const usage = 'Usage: node cueharbor.cjs [--encoding gb18030|big5] [--role 旦] FILE.srt|FILE.vtt\n' +
  '       node cueharbor.cjs --format cuts [--lead-ms 300] [--tail-ms 500] [--role 旦] FILE.vtt\n'+
  '       node cueharbor.cjs --role Mara --format retimed --avoid-other-cues FILE.vtt\n'+
  'Formats: srt (original clock), cuts (keep CSV), retimed (SRT for joined clips), audit (counts and durations).\n'+
  'For cuts and retimed, --avoid-other-cues limits padding to the nearest excluded cue.\n'+
  'This cannot remove overlaps during selected dialogue or inspect actual audio.';
try {
  const {values, positionals} = parseArgs({allowPositionals:true, options:{
    encoding:{type:'string'}, role:{type:'string'}, format:{type:'string',default:'srt'},
    'lead-ms':{type:'string'},'tail-ms':{type:'string'},'avoid-other-cues':{type:'boolean'}, help:{type:'boolean',short:'h'}
  }});
  if (values.help) console.log(usage);
  else {
    if (positionals.length !== 1) throw Error(usage);
    const mode=values.format, trim=values['avoid-other-cues'];
    if (!['cuts','srt','retimed','audit'].includes(mode))
      throw Error('Use --format srt, cuts, retimed or audit.');
    if (mode==='srt' && (values['lead-ms']!==undefined||values['tail-ms']!==undefined))
      throw Error('Use --format cuts, retimed or audit to add rehearsal padding.');
    if (trim && (!['cuts','retimed'].includes(mode) || !values.role))
      throw Error('Use --avoid-other-cues with a role and --format cuts or retimed.');
    const name = positionals[0];
    const fd = fs.openSync(name, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
    let bytes;
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.size > MAX_BYTES) throw Error('Expected a regular subtitle file up to 6 MB.');
      bytes = Buffer.alloc(MAX_BYTES + 1);
      let read = 0, next = 0;
      while (read < bytes.length && (next = fs.readSync(fd, bytes, read, bytes.length - read, null))) read += next;
      bytes = bytes.subarray(0, read);
    } finally { fs.closeSync(fd); }
    const {cues} = readCaptions(bytes, {format:/\.vtt$/i.test(name) ? 'vtt' : 'srt', legacy:values.encoding});
    const selected = selectRole(cues, values.role);
    if (!selected.length) throw Error('No cues matched that role.');
    if (mode==='srt') process.stdout.write(toSrt(selected));
    else {
      const plan=planRehearsal(cues,values.role,values['lead-ms'],values['tail-ms']);
      const clips=trim ? plan.trimmed : plan.full;
      const output=mode==='audit' ? JSON.stringify(plan.stats)+'\n' :
        mode==='cuts' ? cutsCsv(clips) : toSrt(retime(selected,clips));
      process.stdout.write(output);
    }
  }
} catch (error) {
  console.error('CueHarbor: ' + error.message);
  process.exitCode = 1;
}
