# build.ps1 adds this to FFTW's CMake project. FFTW's error texts name its source files: they leave out the folder, which
# may contain the name of the person who built it.
file(TO_NATIVE_PATH "${CMAKE_SOURCE_DIR}" folder)
if(MSVC)
  add_compile_options("/d1trimfile:${folder}")
else()
  add_compile_options("-ffile-prefix-map=${CMAKE_SOURCE_DIR}=.")
endif()
