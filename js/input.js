/* input.js: mouse, keyboard and touch, reduced to one state object the game reads every frame. */
(function (root) {
  'use strict';
  const DS = root.DS;
  class Input {
    constructor(canvas) {
      this.x = root.innerWidth * 0.6; this.y = root.innerHeight * 0.5; this.dx = 0; this.dy = 0; this.inside = false; this.touch = false;
      this.held = {}; this.edge = {}; this.wheel = 0; this.enabled = false; this.onPause = null; this.onTouch = null;
      const KEY = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'breath', ShiftRight: 'breath' };
      const TAP = { KeyC: 'crouch', KeyS: 'crouch', ArrowDown: 'crouch', ControlLeft: 'crouch', KeyR: 'reload', Space: 'scope', KeyQ: 'scope', KeyN: 'nvg', Enter: 'fire', KeyF: 'fire' };
      root.addEventListener('keydown', (e) => {
        if (!this.enabled) return;
        if (e.code === 'Escape' || e.code === 'KeyP') { if (this.onPause) this.onPause(); e.preventDefault(); return; }
        if (KEY[e.code]) { this.held[KEY[e.code]] = true; e.preventDefault(); }
        else if (TAP[e.code]) { if (!e.repeat) this.edge[TAP[e.code]] = true; e.preventDefault(); }
        else if (e.code === 'KeyW' || e.code === 'ArrowUp') { this.wheel += 1; e.preventDefault(); }
      });
      root.addEventListener('keyup', (e) => { if (KEY[e.code]) this.held[KEY[e.code]] = false; });
      root.addEventListener('blur', () => { this.held = {}; });

      canvas.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') { if (e.pointerId === this.finger) { this.dx += e.clientX - this.fx; this.dy += e.clientY - this.fy; this.fx = e.clientX; this.fy = e.clientY; } else if (this.pinch && e.pointerId === this.pinch.id) { this.wheel += (this.pinch.y - e.clientY) / 60; this.pinch.y = e.clientY; } return; }
        if (this.inside) { this.dx += e.clientX - this.x; this.dy += e.clientY - this.y; }
        this.x = e.clientX; this.y = e.clientY; this.inside = true;
      });
      canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') this.inside = false; });
      canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') { this.setTouch(true); if (this.finger === undefined || this.finger === null) { this.finger = e.pointerId; this.fx = e.clientX; this.fy = e.clientY; } else this.pinch = { id: e.pointerId, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ } return; }
        this.setTouch(false); if (!this.enabled) return; this.x = e.clientX; this.y = e.clientY; this.inside = true;
        if (e.button === 0) this.edge.fire = true; if (e.button === 2) { this.edge.scope = true; this.held.scope = true; }
        e.preventDefault();
      });
      const up = (e) => { if (e.pointerId === this.finger) this.finger = null; if (this.pinch && e.pointerId === this.pinch.id) this.pinch = null; if (e.pointerType !== 'touch' && e.button === 2) { this.held.scope = false; this.edge.scopeUp = true; } };
      root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
      root.addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });
      canvas.addEventListener('wheel', (e) => { this.wheel += e.deltaY < 0 ? 1 : -1; e.preventDefault(); }, { passive: false });

      for (const b of document.querySelectorAll('#touch button')) {
        const off = () => { b.classList.remove('on'); if (b.dataset.hold) this.held[b.dataset.hold] = false; };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!this.enabled) return; try { b.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ } if (b.dataset.hold) { this.held[b.dataset.hold] = true; b.classList.add('on'); } else this.edge[b.dataset.tap] = true; });
        b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
        b.addEventListener('contextmenu', (e) => e.preventDefault());
      }
      if (root.matchMedia && root.matchMedia('(pointer: coarse)').matches) this.setTouch(true);
    }
    setTouch(on) { if (this.touch === on) return; this.touch = on; document.body.classList.toggle('touch', on); if (this.onTouch) this.onTouch(on); }
    clear() { this.held = {}; this.edge = {}; this.dx = this.dy = 0; this.wheel = 0; this.finger = null; this.pinch = null; }
    /** Hand over everything since the last frame. */
    take() { const o = { dx: this.dx, dy: this.dy, wheel: this.wheel, edge: this.edge }; this.dx = this.dy = 0; this.wheel = 0; this.edge = {}; return o; }
  }
  DS.Input = Input;
})(window);
