-- GTA VI 100% walkthrough: fix three typos in the guide text. Each line is only changed if it still
-- reads exactly as below, so later edits are never overwritten. A step's tick is tied to its text, so
-- anyone who already ticked the Georgia step or the "more fish" step will see it unticked once.
-- If Play mode is open while this runs, the next save there says the guide changed: save again.
update guides
set body = replace(replace(replace(body,
      'Just follow the story nothing relevant to collect',
      'Just follow the story, nothing relevant to collect'),
      'In a building west of Criminal Operatoon',
      'In a building west of Criminal Operation'),
      'Much more fishes to scan but i will not count since it is too random',
      'Many more fish to scan, but I won’t count them since they’re too random')
where game_id = 'grand-theft-auto-vi'
  and (body like '%Criminal Operatoon%' or body like '%Much more fishes to scan%' or body like '%Just follow the story nothing%');

select id, title, position('Criminal Operation' in body) > 0 as operation_fixed, position('Many more fish' in body) > 0 as fish_fixed
from guides where game_id = 'grand-theft-auto-vi';
