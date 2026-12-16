# 004 · Multires tiles are clipped on the CPU

- **Status:** accepted
- **Context:** tiles beside or behind the camera were drawn as flat or missing triangles in
  the Harbor Light lobby. A tile corner near depth 0 makes the GPU's perspective division
  unstable; clipping in the shader cannot fix a triangle whose vertices are already wrong.

## Decision

Before drawing, each visible tile quad is clipped against a near plane (depth 0.1) in face
coordinates, where depth is linear (Sutherland–Hodgman, `clipNear` in `tile-program.ts`).
The result, at most five points, is drawn as a triangle fan from a `vec2 P[5]` uniform. No
buffers are allocated per tile or per frame.

## Consequences

An e2e test compares a wide view of the tiles with the same view of the cube faces and of
the equirect; it failed before this change and passes after it.
