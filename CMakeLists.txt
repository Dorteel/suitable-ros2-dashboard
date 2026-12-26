cmake_minimum_required(VERSION 3.16)
project(suitable_ros2_dashboard)

find_package(ament_cmake REQUIRED)
find_program(NODE_EXE node REQUIRED)
find_program(NPM_EXE npm REQUIRED)

# Keep the source tree clean and install only locked production dependencies.
set(APP "${CMAKE_CURRENT_BINARY_DIR}/app")
file(MAKE_DIRECTORY "${APP}")
foreach(manifest package.json package-lock.json)
  configure_file("${manifest}" "${APP}/${manifest}" COPYONLY)
endforeach()
add_custom_command(
  OUTPUT "${APP}/node_modules/.installed"
  COMMAND "${NPM_EXE}" ci --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline
  COMMAND "${CMAKE_COMMAND}" -E touch "${APP}/node_modules/.installed"
  DEPENDS "${APP}/package.json" "${APP}/package-lock.json"
  WORKING_DIRECTORY "${APP}"
  VERBATIM)
add_custom_target(dashboard_dependencies ALL DEPENDS "${APP}/node_modules/.installed")

set(DEST share/${PROJECT_NAME}/app)
install(PROGRAMS scripts/dashboard DESTINATION lib/${PROJECT_NAME})
install(FILES package.json server.js config.js discover.py discovery.js model.js history.js sample.js
  DESTINATION ${DEST})
install(DIRECTORY public "${APP}/node_modules" DESTINATION ${DEST})
install(FILES README.md GUIDE.md DESTINATION share/${PROJECT_NAME})

if(BUILD_TESTING)
  enable_testing()
  # Run tests with the build directory's dependencies, even without npm ci in the source.
  foreach(src branches.test.js history.test.js config.test.js server.test.js
              config.js history.js model.js sample.js server.js discovery.js public/branches.js)
    configure_file("${src}" "${APP}/${src}" COPYONLY)
  endforeach()
  file(COPY public DESTINATION "${APP}")
  add_test(NAME dashboard COMMAND "${NODE_EXE}" --test WORKING_DIRECTORY "${APP}")
endif()
ament_package()
