"use strict";

const puzzle = (() => {


  function geometry(n) {
    const cells = Array.from({length: n*n}, (_, i) => i);
    const row = i => Math.floor(i/n);
    const col = i => i%n;
    const near = cells.map(i => cells.filter(j =>
      Math.abs(row(i)-row(j)) + Math.abs(col(i)-col(j)) === 1));
    return {n, cells, row, col, near};
  }

  // Start each connected territory at a cat, then merge adjacent territories.
  function build(g, count, random = Math.random) {
    const pick = list => list[Math.floor(random() * list.length)];
    const {n, cells, near} = g;
    const colors = cells.map(() => -1);
    const need = Array(n).fill(1);
    let last = -2;
    const columns = cells.slice(0,n);
    for (let r=0; r<n; r++) {
      last = pick(columns.filter(c => Math.abs(c-last)>1));
      if (last === undefined) return;
      columns.splice(columns.indexOf(last),1);
      colors[r*n+last] = r;
    }
    const weights = need.map(() => random() ** 2 + 0.025);
    for (let k=n; k<n*n; k++) {
      const edges = [];
      let total = 0;
      for (const i of cells) {
        if (colors[i] >= 0) continue;
        for (const j of near[i]) {
          const color = colors[j];
          if (color < 0) continue;
          total += weights[color];
          edges.push({i, color, total});
        }
      }
      const value = random()*total;
      const edge = edges.find(e => e.total >= value);
      colors[edge.i] = edge.color;
    }
    for (let k=n; k>count; k--) {
      const pairs = [];
      for (const i of cells) {
        for (const j of near[i]) {
          const a = colors[i], b = colors[j];
          if (a < b && need[a] === 1 && need[b] === 1) pairs.push([a,b]);
        }
      }
      if (!pairs.length) return;
      const [a,b] = pick(pairs);
      need[a]++;
      need.splice(b,1);
      for (const i of cells) {
        if (colors[i] === b) colors[i] = a;
        else if (colors[i] > b) colors[i]--;
      }
    }
    return prepare(g, colors, need);
  }

  function prepare(g, colors, need) {
    const {cells, row, col} = g;
    const groups = [];
    function add(label, key, quotas) {
      quotas.forEach((quota,k) => groups.push({
        label, k, quota, members: cells.filter(i => key(i) === k)
      }));
    }
    add("色", i => colors[i], need);
    const ones = Array(g.n).fill(1);
    add("行", row, ones);
    add("列", col, ones);
    const conflict = cells.map(i => cells.map(j =>
      row(i) === row(j) || col(i) === col(j) ||
      (Math.abs(row(i)-row(j)) === 1 && Math.abs(col(i)-col(j)) === 1) ||
      (colors[i] === colors[j] && need[colors[i]] === 1)));
    return {...g, colors, need, groups, conflict};
  }

  // 0 unknown, 1 excluded, 2 cat. Each deduction holds in every completion.
  function direct(p, state) {
    const {cells, conflict} = p;
    const cats = cells.filter(i => state[i] === 2);
    for (const i of cats) {
      const j = cells.find(j => !state[j] && conflict[i][j]);
      if (j !== undefined) return {i:j, value:1, source:i};
    }
    const open = [];
    for (const group of p.groups) {
      const left = group.quota - group.members.filter(i => state[i] === 2).length;
      const free = group.members.filter(i => !state[i]);
      if (!free.length) continue;
      if (!left) return {i:free[0], value:1, group};
      if (free.length === left) return {i:free[0], value:2, group};
      open.push({group, free, left});
    }
    // Placing a cat here must leave enough compatible cells in every group.
    for (const {group, free, left} of open) {
      for (const i of cells) {
        if (state[i]) continue;
        const required = left - Number(free.includes(i));
        if (required && free.filter(j => !conflict[i][j]).length < required)
          return {i, value:1, group, advanced:true};
      }
    }
  }

  // For one-cat colours only. A cover of all live cells by k capacity-one
  // slots for k cats must use every slot exactly once. A cat in an overlap
  // would consume two slots, so every such cell is excluded.
  function hall(p, state, allowBoxes) {
    const live = p.cells.filter(i => !state[i]);
    const remaining = p.n-state.filter(v => v===2).length;
    const choices = p.cells.map(()=>[]);
    function add(slot) {
      const free = slot.members.filter(i=>!state[i]);
      if (!free.length) return;
      const entry = {...slot,free};
      for (const i of free) choices[i].push(entry);
    }
    p.groups.forEach(add);
    if (allowBoxes) {
      for (const i of p.cells) {
        if (p.row(i)<p.n-1 && p.col(i)<p.n-1)
          add({label:"枠",k:i,members:[i,i+1,i+p.n,i+p.n+1]});
      }
    }
    const used = p.cells.map(()=>0);
    const slots = [];
    function search(boxes) {
      const left = remaining-slots.length;
      const pivot = live.find(i=>!used[i]);
      if (pivot===undefined) {
        const i = live.find(i=>used[i]>1);
        if (left===0 && i!==undefined)
          return {i,value:1,slots:slots.slice(),mixed:boxes>0};
        return;
      }
      if (!left) return;
      // Pairwise compatible cells can never share a slot. Their number
      // is a lower bound on how many more slots are needed.
      const separate = [];
      for (const i of live) {
        if (used[i] || separate.some(j=>p.conflict[i][j])) continue;
        separate.push(i);
        if (separate.length>left) return;
      }
      for (const slot of choices[pivot]) {
        const count = boxes+Number(slot.label==="枠");
        if (count>2) continue;
        slots.push(slot);
        for (const i of slot.free) used[i]++;
        const result = search(count);
        if (result) return result;
        for (const i of slot.free) used[i]--;
        slots.pop();
      }
    }
    return search(0);
  }

  function hallStep(p,state) {
    return direct(p,state) || hall(p,state,false) || hall(p,state,true);
  }

  // One level of proof by contradiction. Only eliminate a candidate when
  // placing it forces a conflict or makes a quota impossible.
  function step(p, state, deep = p.deep) {
    if (deep==="hall") return hallStep(p,state);
    const move = direct(p,state);
    if (move || !deep) return move;
    for (const i of p.cells) {
      if (state[i]) continue;
      const test = state.slice();
      test[i] = 2;
      for (;;) {
        const next = direct(p,test);
        if (!next) break;
        test[next.i] = next.value;
      }
      const cats = p.cells.filter(j => test[j]===2);
      const clash = cats.find(j => cats.some(k => k!==j && p.conflict[j][k]));
      const group = p.groups.find(g =>
        g.members.filter(j => test[j]!==1).length < g.quota ||
        g.members.filter(j => test[j]===2).length > g.quota);
      if (group || clash!==undefined) return {i,value:1,chain:true,group,clash};
    }
  }

  function prove(p, deep = false) {
    const state = p.cells.map(() => 0);
    let mixed = 0;
    let hard = 0, phases = 0, chains = 0, advanced = false;
    while (state.includes(0)) {
      const move = step(p,state,deep);
      if (!move) return;
      state[move.i] = move.value;
      if (move.advanced) {
        hard++;
        if (!advanced) phases++;
        advanced = true;
      }
      if (move.value===2) advanced = false;
      if (move.mixed) mixed++;
      if (move.chain) chains++;
    }
    p.answer = state;
    p.mixed = mixed;
    p.hard = hard;
    p.phases = phases;
    p.chains = chains;
    p.deep = deep;
    return p;
  }

  return {geometry, build, prepare, step, prove};
})();
