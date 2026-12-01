package main

import (
	"image"
	"image/color"
)

// Init3D resets the voxel scene and switches to 3D mode.
func (s *Surface) Init3D(voxelSize, spacing float64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if voxelSize <= 0 {
		voxelSize = 8
	}
	if spacing <= 0 {
		spacing = 10
	}
	s.mode = "3d"
	s.voxelSize, s.spacing = voxelSize, spacing
	s.vox = map[[3]int]color.RGBA{}
	s.batch, s.frozen = 0, nil
	s.version++
}

func (s *Surface) bump3D() {
	if s.batch == 0 {
		s.version++
	}
}

func (s *Surface) SetVoxel(x, y, z int, c color.RGBA) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.mode != "3d" {
		s.mode = "3d"
	}
	s.vox[[3]int{x, y, z}] = c
	s.bump3D()
}

func (s *Surface) RemoveVoxel(x, y, z int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	k := [3]int{x, y, z}
	if _, ok := s.vox[k]; ok {
		delete(s.vox, k)
		s.bump3D()
	}
}

func (s *Surface) GetVoxel(x, y, z int) (color.RGBA, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c, ok := s.vox[[3]int{x, y, z}]
	return c, ok
}

func (s *Surface) Clear3D() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.vox = map[[3]int]color.RGBA{}
	s.bump3D()
}

func (s *Surface) BeginBatch() {
	s.mu.Lock()
	if s.batch == 0 {
		s.frozen = nil
		if s.img != nil {
			s.frozen = image.NewRGBA(s.img.Bounds())
			copy(s.frozen.Pix, s.img.Pix)
		}
	}
	s.batch++
	s.mu.Unlock()
}

func (s *Surface) EndBatch() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.batch > 0 {
		s.batch--
		if s.batch == 0 {
			s.frozen = nil
			s.version++
		}
	}
}

// Voxels returns a snapshot copy of all voxels.
func (s *Surface) Voxels() map[[3]int]color.RGBA {
	s.mu.Lock()
	defer s.mu.Unlock()
	cp := make(map[[3]int]color.RGBA, len(s.vox))
	for k, v := range s.vox {
		cp[k] = v
	}
	return cp
}

func (s *Surface) VoxelCount() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.vox)
}
